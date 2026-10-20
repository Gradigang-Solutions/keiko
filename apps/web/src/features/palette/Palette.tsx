import { CommandError, type CommandListItem, type SettingsSection } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useDirection } from '@keiko/ui-web/components/direction'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { toast } from '@keiko/ui-web/components/sonner'
import { themes, type ThemeId } from '@keiko/tokens'
import { cn } from 'cn'
import { Check, ChevronRight, CornerDownLeft, Sparkle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { useDeckOptions } from '@/components/DeckSelect'
import { useStartReview } from '@/features/review'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { setPreview } from '@/lib/preview'
import { keysOf } from '@/lib/shortcuts'
import { useQuery } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { useLongChanges } from '@/components/LongChange'

/**
 * Commands the palette doesn't list though they run without params: the palette's and search's
 * own steps, and what only makes sense on one screen or inside a flow.
 */
const notListed = new Set([
  'ui.palette.open',
  'ui.palette.close',
  'ui.palette.askAi',
  'ui.search.close',
  'ui.search.result.open',
  'ui.search.askAi',
  'ui.search.filter.set',
  'ui.settingPreview.clear',
  'onboarding.complete',
  'onboarding.skip',
  'settings.general.onboarded.set',
  // More is a phone's screen (its tab bar's), and the palette is for the desktop.
  'nav.more.open',
])
/** `ui.*` commands that act anywhere (the others act on one screen's state). */
const anywhere = new Set([
  'ui.profileEditor.open',
  'ui.recoveryKey.replace',
  'ui.newCard.open',
  'ui.newDeck.open',
  'ui.newTopic.open',
  'ui.import.open',
  'ui.export.open',
  'ui.search.open',
  'ui.sidebar.set',
])

type Group = 'recent' | 'navigate' | 'create' | 'review' | 'app' | 'sync' | 'settings' | 'shortcuts'
const groupTitles: Record<Group, MessageKey> = {
  recent: 'palette.recent',
  navigate: 'palette.navigate',
  create: 'palette.create',
  review: 'palette.review',
  app: 'palette.app',
  sync: 'palette.sync',
  settings: 'screen.settings',
  shortcuts: 'settings.shortcuts',
}
// What people come for first (making things, studying, sync, settings); going places, and undo
// and redo (their keys are quicker), last.
const groupOrder: Group[] = [
  'recent',
  'create',
  'review',
  'sync',
  'settings',
  'shortcuts',
  'navigate',
  'app',
]

/** A setting's key from its command id (`settings.<key>.set`). */
const settingKey = (id: string) => (id.startsWith('settings.') ? id.slice(9, -4) : null)

/** The Settings page a setting is on. */
const sectionOf: Record<string, SettingsSection> = {
  general: 'general',
  review: 'review',
  ai: 'ai',
  appearance: 'appearance',
  sync: 'sync',
  connectedApps: 'connectedApps',
}

function groupOf(item: CommandListItem): Group {
  const [namespace] = item.id.split('.')
  if (namespace === 'nav' || item.id === 'ui.search.open') return 'navigate'
  if (namespace === 'settings') return 'settings'
  if (namespace === 'review') return 'review'
  if (['sync', 'account', 'device', 'connection'].includes(namespace!)) return 'sync'
  if (item.id === 'ui.profileEditor.open' || item.id === 'ui.recoveryKey.replace') return 'sync'
  if (item.id === 'ui.presetEditor.open') return 'settings'
  if (item.id.startsWith('ui.new') || item.id === 'ui.import.open') return 'create'
  return 'app'
}

/** Whether the palette lists a command (12 · decided: what runs directly, and settings). */
function listed(item: CommandListItem): boolean {
  if (notListed.has(item.id)) return false
  const key = settingKey(item.id)
  // Settings it can set: picked from options or typed as one value. Not the AI's (they come with
  // `packages/ai`), nor one made of several fields (the reminders' switch and time), which would
  // read as "[object Object]".
  if (key) {
    const { value } = item
    const composite = value !== null && typeof value === 'object' && !Array.isArray(value)
    return !key.startsWith('ai.') && (item.options !== undefined || !composite)
  }
  if (item.params === 'required' || item.confirm) return false
  if (item.id.startsWith('ui.')) return anywhere.has(item.id)
  return true
}

/**
 * Commands that act on one deck, topic, preset or note type: the palette lists them, and picks the
 * item first. Study a deck is `review.start` too, with a deck (the plain one studies everything).
 */
interface Picker {
  id: string
  kind: 'deck' | 'topic' | 'preset' | 'noteType'
  /** Its own title, when it's a second row of a command listed already. */
  title?: MessageKey
}
const pickers: readonly Picker[] = [
  { id: 'nav.deck.open', kind: 'deck' },
  { id: 'nav.topic.open', kind: 'topic' },
  { id: 'review.start', kind: 'deck', title: 'palette.studyDeck' },
  { id: 'ui.presetEditor.open', kind: 'preset' },
  { id: 'nav.noteType.open', kind: 'noteType' },
]

/** A typed value for a setting without options: as the field shows it, and back. */
function typedText(key: string, value: JsonValue | undefined): string {
  if (Array.isArray(value)) return value.join(' ')
  if (key === 'review.retention' && typeof value === 'number')
    return String(Math.round(value * 100))
  return value === undefined || value === null ? '' : String(value)
}
function typedValue(
  key: string,
  current: JsonValue | undefined,
  text: string,
): JsonValue | undefined {
  const raw = text.trim()
  // Nothing typed isn't a value (an empty number would read as 0).
  if (raw === '') return undefined
  if (Array.isArray(current)) return raw.split(/[\s,]+/).filter(Boolean)
  if (typeof current === 'number') {
    const n = Number(raw.replace('%', '').replace(',', '.'))
    return key === 'review.retention' && n > 1 ? n / 100 : n
  }
  return raw
}

/** Text as a search compares it: lower case, without spaces, dots, colons and path arrows. */
const searchable = (text: string) => text.toLowerCase().replaceAll(/[\s.:›]+/g, '')

/** Where `needle`'s letters fall in `text`, in order (a fuzzy match); null when they don't. */
function fuzzy(text: string, needle: string): { score: number; at: number[] } | null {
  const lower = text.toLowerCase()
  const at: number[] = []
  let from = 0
  let score = 0
  for (const char of needle) {
    const i = lower.indexOf(char, from)
    if (i < 0) return null
    // Letters next to each other, and at word starts, count more.
    score += i === from ? 3 : 1
    if (i === 0 || ' :'.includes(lower[i - 1]!)) score += 2
    at.push(i)
    from = i + 1
  }
  return { score, at }
}

function Letters({ text, at }: { text: string; at: readonly number[] }) {
  if (at.length === 0) return <>{text}</>
  const marks = new Set(at)
  return (
    <>
      {[...text].map((char, i) =>
        marks.has(i) ? (
          <span key={i} className="font-semibold text-brand-text">
            {char}
          </span>
        ) : (
          char
        ),
      )}
    </>
  )
}

/** How a setting's value reads in the palette ("Match system", "90%", "On"). */
function useValueLabel() {
  const t = useT()
  const intl = useIntl()
  const format = useFormat()
  return (key: string, value: JsonValue | undefined): string => {
    if (value === undefined || value === null) return ''
    if (typeof value === 'boolean') return value ? t('palette.on') : t('palette.off')
    const labels: Record<string, Record<string, MessageKey>> = {
      'appearance.theme': { system: 'settings.theme.system' },
      'appearance.cardFont': { serif: 'settings.font.serif', sans: 'settings.font.sans' },
      'appearance.density': {
        comfortable: 'settings.density.comfortable',
        compact: 'settings.density.compact',
      },
      'general.startScreen': {
        home: 'screen.home',
        decks: 'screen.decks',
        topics: 'screen.topics',
        lastScreen: 'settings.lastScreen',
      },
    }
    if (typeof value === 'string' && labels[key]?.[value]) return t(labels[key][value]!)
    if (themeKeys.has(key) && typeof value === 'string' && value in themes) {
      return themes[value as ThemeId].name
    }
    if (key === 'general.language') {
      if (value === 'system') return t('settings.system')
      return new Intl.DisplayNames([String(value)], { type: 'language' }).of(String(value)) ?? ''
    }
    if (key === 'general.weekStart') {
      const offset = { monday: 0, sunday: 6, saturday: 5 }[String(value)] ?? 0
      return intl.formatDate(Date.UTC(2024, 0, 1 + offset), { weekday: 'long', timeZone: 'UTC' })
    }
    if (key === 'review.scheduler') return value === 'sm2' ? 'SM-2' : 'FSRS'
    if (key === 'review.retention' && typeof value === 'number') return format.percent(value)
    if (Array.isArray(value)) return value.join(' ')
    if (typeof value === 'object') return ''
    return String(value)
  }
}

/** The settings that name a theme. */
const themeKeys = new Set(['appearance.theme', 'appearance.lightTheme', 'appearance.darkTheme'])

/** An option's mark: a theme's paper with its accent. */
function OptionMark({ settingKey: key, value }: { settingKey: string; value: JsonValue }) {
  if (themeKeys.has(key) && typeof value === 'string' && value in themes) {
    const { colors } = themes[value as ThemeId]
    return (
      <span
        className="flex size-4 items-center justify-center rounded-full border"
        style={{ background: colors.paper, borderColor: colors.line }}
      >
        <span className="size-2 rounded-full" style={{ background: colors.accent }} />
      </span>
    )
  }
  return null
}

/**
 * The ⌘P palette (12): every command that runs directly, by kind, with its shortcut; settings
 * with their value, opening their options (Appearance's previewed live as you move), or a field
 * to type it when it has none; commands acting on one deck or topic pick it first. Recent
 * commands come first.
 */
export function Palette() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const askAi = useAskAi()
  const long = useLongChanges()
  /** Runs a command picked here; one that recalculates many cards' schedules asks first. */
  const runPicked = (id: string, params: unknown) =>
    (long.run as (id: string, params: unknown, o: { actor: 'palette' }) => Promise<boolean>)(
      id,
      params,
      { actor: 'palette' },
    )
  const valueLabel = useValueLabel()
  // Into a setting's options is toward the reading direction's end; back is toward its start.
  const rtl = useDirection() === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [options, setOptions] = useState<CommandListItem | null>(null)
  /** A setting without options, its value being typed. */
  const [typing, setTyping] = useState<CommandListItem | null>(null)
  /** A command acting on one deck or topic, the item being picked. */
  const [picking, setPicking] = useState<{ item: CommandListItem; picker: Picker } | null>(null)
  const decks = useDeckOptions(open)
  const topics = useQuery('topic.list', open ? { sort: 'name' } : null)
  const presets = useQuery('preset.list', open ? undefined : null)
  const noteTypes = useQuery('noteType.list', open ? undefined : null)
  const account = useQuery('account.get', undefined)
  /** A command whose shortcut is being recorded: the next keys pressed. */
  const [recording, setRecording] = useState<CommandListItem | null>(null)
  const startReview = useStartReview()
  const recent = useView('palette.recent')
  const commands = useQuery('command.list', open ? {} : null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const titleOf = (item: CommandListItem, picker?: Picker) => {
    if (picker?.title) return t(picker.title)
    const key = `command.${item.id}` as MessageKey
    const title = t(key)
    return title === key ? item.title : title
  }
  const locationOf = (item: CommandListItem) => {
    const key = settingKey(item.id)
    if (!key) return null
    const section = sectionOf[key.split('.')[0]!]
    return section ? `${t('screen.settings')} › ${t(`settings.${section}`)}` : t('screen.settings')
  }

  const close = () => {
    setPreview(null)
    // Whatever step it was in ends with it: no recording outlives the palette.
    setRecording(null)
    setOpen(false)
  }

  type Row = {
    item: CommandListItem
    group: Group
    at: number[]
    picker?: Picker
    /** A row to change its command's shortcut. */
    shortcut?: true
  }
  type Listed = { item: CommandListItem; picker?: Picker; shortcut?: true }
  const groupOfRow = (row: Listed): Group => (row.shortcut ? 'shortcuts' : groupOf(row.item))
  const rows = useMemo<Row[]>(() => {
    // The account's dialogs only with an account.
    const accountOnly = new Set(['ui.profileEditor.open', 'ui.recoveryKey.replace'])
    const all: Listed[] = (commands ?? [])
      .filter((item) => listed(item) && (account?.userId || !accountOnly.has(item.id)))
      .map((item) => ({ item }))
    for (const picker of pickers) {
      const item = commands?.find((command) => command.id === picker.id)
      if (item) all.push({ item, picker })
    }
    // Every command with a key, to change it (Keyboard shortcuts, 08f).
    for (const item of commands ?? []) if (item.keys) all.push({ item, shortcut: true })
    const rowOf = (row: Listed, group: Group, at: number[]): Row => ({
      item: row.item,
      group,
      at,
      ...(row.picker ? { picker: row.picker } : {}),
      ...(row.shortcut ? { shortcut: true as const } : {}),
    })
    const needle = text.trim().toLowerCase()
    if (needle) {
      // A row matches by its path (where it is, then its title: "settings appearance" finds
      // Appearance's settings) as one run of letters or word by word, or by its id, before its
      // title's letters anywhere in order; case, spaces and dots aside.
      const wanted = searchable(needle)
      const matchOf = (row: Listed) => {
        const title = titleOf(row.item, row.picker)
        const where = row.shortcut
          ? t('settings.shortcuts')
          : (locationOf(row.item) ?? t(groupTitles[groupOf(row.item)]))
        const path = searchable(`${where} ${title}`)
        const at = path.indexOf(wanted)
        if (at >= 0) return { score: 1000 - at, at: [] as number[] }
        // Its words in order, with others between ("navigate deck", "settings theme").
        const words = needle
          .split(/[\s.:›]+/)
          .filter(Boolean)
          .map(searchable)
        let from = 0
        for (const word of words) {
          const found = path.indexOf(word, from)
          from = found < 0 ? -1 : found + word.length
          if (from < 0) break
        }
        if (words.length > 1 && from >= 0) return { score: 800 - from, at: [] as number[] }
        // A shortcut row is found by its path; its command, by its id and title too.
        if (row.shortcut) return null
        if (wanted && searchable(row.item.id).includes(wanted)) return { score: 500, at: [] }
        return fuzzy(title, needle)
      }
      return all
        .map((row) => ({ row, match: matchOf(row) }))
        .filter((found) => found.match !== null)
        .toSorted((a, b) => b.match!.score - a.match!.score)
        .map(({ row, match }) => rowOf(row, groupOfRow(row), match!.at))
    }
    const recentRows = recent
      .map((id) => all.find((row) => row.item.id === id && !row.picker && !row.shortcut))
      .filter((row) => row !== undefined)
      .map((row) => rowOf(row, 'recent', []))
    const rest = all
      .filter((row) => row.picker || row.shortcut || !recent.includes(row.item.id))
      .map((row) => rowOf(row, groupOfRow(row), []))
      .toSorted((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group))
    return [...recentRows, ...rest]
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `titleOf` follows the language
  }, [commands, text, recent, account])

  // In a setting's options: its values, the ones the filter keeps.
  const choicesOf = (item: CommandListItem | null, filter: string) =>
    (item?.options ?? []).filter((value) =>
      valueLabel(settingKey(item?.id ?? '') ?? '', value)
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    )
  const shownChoices = choicesOf(options, text)
  // Picking: the decks or topics the filter keeps.
  const picks = useMemo(() => {
    if (!picking) return []
    const items =
      (picking.picker.kind === 'deck'
        ? decks
        : picking.picker.kind === 'topic'
          ? topics
          : picking.picker.kind === 'preset'
            ? presets?.map((preset) => ({ id: preset.id, path: preset.name }))
            : // Built-in types have no page: they can't change.
              noteTypes
                ?.filter((type) => !type.builtIn)
                .map((type) => ({ id: type.id, path: type.name }))) ?? []
    // The path's letters in order, separators aside ("chemacid": chemistry::acids), the best
    // matches first.
    const needle = searchable(text)
    if (!needle) return items.map((item) => ({ id: item.id, path: item.path }))
    return items
      .map((item) => ({ id: item.id, path: item.path, match: fuzzy(item.path, needle) }))
      .filter((item) => item.match !== null)
      .toSorted((a, b) => b.match!.score - a.match!.score)
      .map(({ id, path }) => ({ id, path }))
  }, [picking, decks, topics, presets, noteTypes, text])
  const count = options ? shownChoices.length : picking ? picks.length : typing ? 0 : rows.length
  // What's highlighted first: the current value among a setting's options (so nothing changes
  // until you move), none when it isn't one of them and nothing is typed, the first row
  // otherwise. Set with the change, not after it, so the preview never shows another
  // value in between.
  const startOn = (item: CommandListItem | null, filter: string) => {
    const at = choicesOf(item, filter).findIndex(
      (value) => JSON.stringify(value) === JSON.stringify(item?.value),
    )
    return at >= 0 ? at : item && !filter.trim() ? -1 : 0
  }
  const filterBy = (next: string) => {
    setText(next)
    setActive(startOn(options, next))
  }
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  // Moving through Appearance's options previews them.
  useEffect(() => {
    const key = options ? settingKey(options.id) : null
    const value = shownChoices[active]
    if (!key?.startsWith('appearance.')) return
    // Nothing highlighted: the stored value shows.
    const preview =
      value === undefined
        ? bus.execute('ui.settingPreview.clear')
        : bus.execute('ui.settingPreview.set', { key, value })
    void preview.catch(console.error)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option highlighted
  }, [options, active, text])

  // In Appearance's options, holding Shift hides the palette and its dim, to see the option
  // highlighted on the whole app; ↑ and ↓ still move. Any other key, or letting go, brings it back.
  const previewing = !!options && !!settingKey(options.id)?.startsWith('appearance.')
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    setPeeking(false)
    if (!open || !previewing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setPeeking(true)
      else if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') setPeeking(false)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setPeeking(false)
    }
    const stop = () => setPeeking(false)
    window.addEventListener('keydown', onKeyDown, { capture: true })
    window.addEventListener('keyup', onKeyUp, { capture: true })
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true })
      window.removeEventListener('keyup', onKeyUp, { capture: true })
      window.removeEventListener('blur', stop)
    }
  }, [open, previewing])

  useUiAction('palette.open', () => {
    setText('')
    setActive(0)
    setOptions(null)
    setTyping(null)
    setPicking(null)
    setRecording(null)
    setOpen(true)
  })
  useUiAction('palette.close', close)
  useUiAction('palette.askAi', () => {
    const asked = text.trim()
    if (!askAi || !asked || options || picking || typing) return
    close()
    askAi.ask(asked)
  })
  useUiAction('settingPreview.set', ({ key, value }) => setPreview({ key, value }))
  useUiAction('settingPreview.clear', () => setPreview(null))

  const remember = (id: string) =>
    saveView('palette.recent', [id, ...recent.filter((other) => other !== id)].slice(0, 5))

  const choose = (row: Row | undefined) => {
    if (!row) return
    const { item } = row
    const key = settingKey(item.id)
    if (row.shortcut) {
      setText('')
      setRecording(item)
      return
    }
    if (row.picker) {
      setText('')
      setActive(0)
      setPicking({ item, picker: row.picker })
      return
    }
    if (key && item.options) {
      setText('')
      setOptions(item)
      setActive(startOn(item, ''))
      return
    }
    if (key) {
      // No options to pick from: its value, typed here.
      setTyping(item)
      setText(typedText(key, item.value))
      return
    }
    remember(item.id)
    close()
    const run = bus.execute as (
      id: string,
      params: undefined,
      options: { actor: 'palette' },
    ) => Promise<unknown>
    run(item.id, undefined, { actor: 'palette' }).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'unavailable') {
        toast(t('palette.unavailable'))
      } else reportFailure(t, error)
    })
  }
  const apply = (value: JsonValue | undefined) => {
    if (!options || value === undefined) return
    remember(options.id)
    setOpen(false)
    // The preview stays until the value is stored, so nothing flashes back in between. One that
    // recalculates many cards' schedules asks first.
    runPicked(options.id, { value })
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setPreview(null))
  }
  /** The typed value, stored; refused (out of range, not a step), it says why and stays. */
  const applyTyped = () => {
    const key = typing && settingKey(typing.id)
    if (!typing || !key) return
    const value = typedValue(key, typing.value, text)
    if (value === undefined) {
      toast.error(t('palette.invalidValue'))
      return
    }
    runPicked(typing.id, { value })
      .then(() => {
        remember(typing.id)
        close()
      })
      .catch((error: unknown) => {
        if (error instanceof CommandError && error.code === 'invalidParams') {
          toast.error(t('palette.invalidValue'))
        } else reportFailure(t, error)
      })
  }
  const pick = (target: { id: string } | undefined) => {
    if (!picking || !target) return
    const { item, picker } = picking
    close()
    if (item.id === 'review.start') {
      void startReview({ scope: { kind: 'deck', deckId: target.id } })
      return
    }
    const params =
      picker.kind === 'deck'
        ? { deckId: target.id }
        : picker.kind === 'topic'
          ? { topicId: target.id }
          : picker.kind === 'preset'
            ? { presetId: target.id }
            : { noteTypeId: target.id }
    runPicked(item.id, params).catch((error: unknown) => reportFailure(t, error))
  }
  const back = () => {
    void bus.execute('ui.settingPreview.clear').catch(console.error)
    setTyping(null)
    setPicking(null)
    setRecording(null)
    setOptions(null)
    setText('')
    setActive(0)
    input.current?.focus()
  }

  // Recording a shortcut, while the palette is open: the next keys pressed are the new
  // combination, and nothing else acts on them; Esc cancels, Backspace resets it to its
  // default. One combination at a time: keys pressed while it's being saved are ignored, and a
  // refused one (taken) lets another be tried.
  useEffect(() => {
    if (!recording || !open) return
    let saving = false
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (saving) return
      if (event.key === 'Escape') return back()
      const commandId = recording.id
      const done = (work: Promise<unknown>) => {
        saving = true
        return work
          .then(() => {
            toast.success(t('palette.shortcutSaved', { command: titleOf(recording) }))
            close()
          })
          .catch((error: unknown) => {
            saving = false
            const other =
              error instanceof CommandError && error.data?.['conflictWith']
                ? commands?.find((c) => c.id === error.data!['conflictWith'])
                : undefined
            if (other) toast.error(t('palette.shortcutTaken', { command: titleOf(other) }))
            else reportFailure(t, error)
          })
      }
      if (event.key === 'Backspace') {
        void done(bus.execute('shortcut.reset', { commandId }))
        return
      }
      const keys = keysOf(event)
      // A modifier alone: wait for the key it goes with.
      if (keys) void done(bus.execute('shortcut.update', { commandId, keys }))
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- while this command is recorded
  }, [recording, open])

  return (
    <Dialog open={open} onOpenChange={(on) => !on && close()}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={cn('transition-opacity', peeking && 'opacity-0')}
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0 transition-opacity',
          peeking && 'pointer-events-none opacity-0',
          phone
            ? 'inset-0 h-dvh max-w-none translate-0 rounded-none border-0 pt-[env(safe-area-inset-top)]'
            : 'top-24 max-h-[min(720px,calc(100dvh-8rem))] translate-y-0 sm:max-w-[640px]',
        )}
        onEscapeKeyDown={(event) => {
          if (options || typing || picking) {
            event.preventDefault()
            back()
          }
        }}
      >
        <DialogTitle className="sr-only">{t('palette.title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('palette.placeholder')}</DialogDescription>
        <div className="flex h-[58px] shrink-0 items-center gap-3 border-b border-line-soft px-5">
          <span className="font-mono text-[18px] text-brand-text">{'>'}</span>
          {(options ?? typing ?? picking ?? recording) && (
            <button
              type="button"
              className="flex shrink-0 items-center gap-1 rounded-md bg-pane px-2 py-1 text-[13px] text-ink-2"
              onClick={back}
            >
              {picking
                ? titleOf(picking.item, picking.picker)
                : recording
                  ? `${t('settings.shortcuts')} › ${titleOf(recording)}`
                  : titleOf((options ?? typing)!)}
              <ChevronRight className="size-3.5 rtl:-scale-x-100" />
            </button>
          )}
          <input
            ref={input}
            autoFocus
            dir="auto"
            value={text}
            placeholder={
              typing
                ? t('palette.typeValue')
                : options || picking
                  ? t('palette.filter')
                  : t('palette.placeholder')
            }
            aria-label={t('palette.title')}
            className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink-4"
            onChange={(event) => filterBy(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((i) => Math.min(count - 1, i + 1))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((i) => Math.max(0, i - 1))
              } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void bus.execute('ui.palette.askAi').catch(console.error)
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (options) apply(shownChoices[active])
                else if (typing) applyTyped()
                else if (picking) pick(picks[active])
                else choose(rows[active])
              } else if (event.key === forward && !options && !typing && !picking && text === '') {
                const row = rows[active]
                if (row && (row.picker || row.shortcut || settingKey(row.item.id))) {
                  event.preventDefault()
                  choose(row)
                }
              } else if (
                (event.key === backward || event.key === 'Backspace') &&
                (options || picking || typing) &&
                text === ''
              ) {
                event.preventDefault()
                back()
              }
            }}
          />
          <Kbd>Esc</Kbd>
        </div>
        <div
          ref={list}
          role="listbox"
          aria-label={t('palette.title')}
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {recording ? (
            <p className="px-3 py-3 text-[13px] text-ink-3">
              {t('palette.recording', { command: titleOf(recording) })}
              {recording.keys && (
                <span className="ms-2 inline-flex align-middle">
                  <Shortcut keys={recording.keys} />
                </span>
              )}
            </p>
          ) : typing ? (
            <p className="px-3 py-3 text-[13px] text-ink-3">
              {t('palette.typing', {
                setting: [locationOf(typing), titleOf(typing)].filter(Boolean).join(' › '),
                current: valueLabel(settingKey(typing.id)!, typing.value),
              })}
              {typing.range && (
                <>
                  {' '}
                  {t('palette.range', {
                    min: valueLabel(settingKey(typing.id)!, typing.range.min),
                    max: valueLabel(settingKey(typing.id)!, typing.range.max),
                  })}
                </>
              )}
            </p>
          ) : picking ? (
            picks.map((target, i) => (
              <PaletteRow
                key={target.id}
                active={i === active}
                onHover={() => setActive(i)}
                onClick={() => pick(target)}
                title={
                  <span dir="auto" className={cn(picking.picker.kind === 'topic' && 'font-mono')}>
                    {target.path}
                  </span>
                }
              />
            ))
          ) : options ? (
            <>
              <div className="px-3 pt-2 pb-1.5 text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                {[locationOf(options), titleOf(options)].filter(Boolean).join(' › ')}
              </div>
              {shownChoices.map((value, i) => (
                <PaletteRow
                  key={JSON.stringify(value)}
                  active={i === active}
                  onHover={() => setActive(i)}
                  onClick={() => apply(value)}
                  icon={<OptionMark settingKey={settingKey(options.id)!} value={value} />}
                  title={valueLabel(settingKey(options.id)!, value)}
                  end={
                    JSON.stringify(value) === JSON.stringify(options.value) ? (
                      <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                        {t('palette.current')}
                        <Check className="size-3.5 text-brand-text" />
                      </span>
                    ) : i === active ? (
                      <span className="font-mono text-[11.5px] text-ink-4">{options.id}</span>
                    ) : null
                  }
                />
              ))}
              {settingKey(options.id)?.startsWith('appearance.') &&
                shownChoices[active] !== undefined &&
                JSON.stringify(shownChoices[active]) !== JSON.stringify(options.value) && (
                  <p className="mx-2 mt-2 rounded-lg border border-line bg-pane/50 px-3 py-2.5 text-[13px] text-ink-2">
                    {t('palette.previewing', {
                      option: valueLabel(settingKey(options.id)!, shownChoices[active]),
                      current: valueLabel(settingKey(options.id)!, options.value),
                    })}
                  </p>
                )}
            </>
          ) : (
            rows.map((row, i) => {
              const heading = !text.trim() && (i === 0 || rows[i - 1]!.group !== row.group)
              const key = settingKey(row.item.id)
              return (
                <div
                  key={`${row.group}:${row.item.id}:${row.picker?.kind ?? ''}:${row.shortcut ? 's' : ''}`}
                >
                  {heading && (
                    <div className="px-3 pt-3 pb-1.5 text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                      {t(groupTitles[row.group])}
                    </div>
                  )}
                  <PaletteRow
                    active={i === active}
                    onHover={() => setActive(i)}
                    onClick={() => choose(row)}
                    title={<Letters text={titleOf(row.item, row.picker)} at={row.at} />}
                    detail={row.shortcut ? t('settings.shortcuts') : locationOf(row.item)}
                    end={
                      <>
                        {i === active && !phone && (
                          <span className="font-mono text-[11.5px] text-ink-4">{row.item.id}</span>
                        )}
                        {key && (
                          <span className="text-[13px] text-ink-3">
                            {valueLabel(key, row.item.value)}
                          </span>
                        )}
                        {row.item.keys && !row.picker && <Shortcut keys={row.item.keys} />}
                        {(row.picker || row.shortcut || key) && (
                          <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
                        )}
                      </>
                    }
                  />
                </div>
              )
            })
          )}
          {count === 0 && !typing && !recording && (
            <p className="px-3 py-10 text-center text-[14px] text-ink-4">{t('palette.nothing')}</p>
          )}
          {askAi && text.trim() && !options && !picking && !typing && !recording && (
            <PaletteRow
              active={false}
              onHover={() => {}}
              onClick={() => void bus.execute('ui.palette.askAi').catch(console.error)}
              icon={<Sparkle className="size-4 text-brand-text" />}
              title={t('palette.askAi', { query: text.trim() })}
              end={<Shortcut keys="Mod+Enter" />}
            />
          )}
        </div>
        {!phone && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft bg-pane/50 px-4 py-2.5 text-[12px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {options ? t('palette.preview') : t('search.navigate')}
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
              {options || typing ? t('palette.apply') : t('palette.run')}
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>{(options || typing || picking ? !rtl : rtl) ? '←' : '→'}</Kbd>
              {options || typing || picking ? t('palette.back') : t('palette.openOptions')}
            </span>
            {previewing && (
              <span className="flex items-center gap-1.5">
                <Shortcut keys="Shift" />
                {t('palette.peek')}
              </span>
            )}
            <span className="ms-auto">{t('palette.count', { count: rows.length })}</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function PaletteRow({
  active,
  onHover,
  onClick,
  icon,
  title,
  detail,
  end,
}: {
  active: boolean
  onHover: () => void
  onClick: () => void
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
}) {
  return (
    <div
      role="option"
      aria-selected={active}
      data-active={active ? '' : undefined}
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2',
        active && 'bg-brand-soft',
      )}
      onMouseMove={onHover}
      onClick={onClick}
    >
      {icon}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-[14px] text-ink-1">{title}</span>
        {detail && <span className="truncate text-[12.5px] text-ink-4">{detail}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2.5">{end}</span>
    </div>
  )
}
