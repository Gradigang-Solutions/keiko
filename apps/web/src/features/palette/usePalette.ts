import { CommandError, type CommandListItem, type SettingsSection } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import { useDirection } from '@keiko/ui-web/components/direction'
import { toast } from '@keiko/ui-web/components/sonner'
import { themes, type ThemeId } from '@keiko/tokens'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useDeckOptions } from '@/components/DeckSelect'
import { useLongChanges } from '@/components/LongChange'
import { useStartReview } from '@/features/review'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { setPreview } from '@/lib/preview'
import { useQuery } from '@/lib/read'
import { useSettingOptions } from '@/lib/settingOptions'
import { keysOf } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import {
  fuzzy,
  groupOrder,
  groupTitles,
  isPercent,
  paletteOf,
  pickTitles,
  searchable,
  settingKey,
  settingsPages,
  themeKeys,
  typedText,
  typedValue,
  type Group,
  type Picker,
} from './items'

export interface Row {
  item: CommandListItem
  group: Group
  at: number[]
  picker?: Picker
  shortcut?: true
}
type Listed = { item: CommandListItem; picker?: Picker; shortcut?: true }

const groupOfRow = (row: Listed): Group => (row.shortcut ? 'shortcuts' : paletteOf(row.item).group)

function useValueLabel() {
  const t = useT()
  const format = useFormat()
  const options: Partial<Record<string, readonly { value: string; label: string }[]>> =
    useSettingOptions()
  return (item: CommandListItem, value: JsonValue | undefined): string => {
    const key = settingKey(item) ?? ''
    if (value === undefined || value === null) return ''
    if (typeof value === 'boolean') return value ? t('palette.on') : t('palette.off')
    const option = options[key]?.find((o) => o.value === value)
    if (option) return option.label
    if (key === 'appearance.theme' && value === 'system') return t('settings.theme.system')
    if (themeKeys.has(key) && typeof value === 'string' && value in themes) {
      return themes[value as ThemeId].name
    }
    if (isPercent(item) && typeof value === 'number') return format.percent(value)
    if (Array.isArray(value)) return value.join(' ')
    if (typeof value === 'object') return ''
    return String(value)
  }
}

/** The palette's state and keys: the command list, or a setting's options, value or shortcut. */
export function usePalette() {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const askAi = useAskAi()
  const long = useLongChanges()
  const runPicked = (id: string, params: unknown) =>
    (long.run as (id: string, params: unknown, o: { actor: 'palette' }) => Promise<boolean>)(
      id,
      params,
      { actor: 'palette' },
    )
  const valueLabel = useValueLabel()
  const rtl = useDirection() === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [options, setOptions] = useState<CommandListItem | null>(null)
  const [typing, setTyping] = useState<CommandListItem | null>(null)
  const [picking, setPicking] = useState<{ item: CommandListItem; picker: Picker } | null>(null)
  const decks = useDeckOptions(open)
  const topics = useQuery('topic.list', open ? { sort: 'name' } : null)
  const presets = useQuery('preset.list', open ? undefined : null)
  const noteTypes = useQuery('noteType.list', open ? undefined : null)
  const account = useQuery('account.get', undefined)
  const [recording, setRecording] = useState<CommandListItem | null>(null)
  const startReview = useStartReview()
  const recent = useView('palette.recent')
  const commands = useQuery('command.list', open ? { meta: true } : null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const titleOf = (item: CommandListItem, picker?: Picker) => {
    if (picker?.title) return t(picker.title)
    const key = `command.${item.id}` as MessageKey
    const title = t(key)
    return title === key ? item.title : title
  }
  const locationOf = (item: CommandListItem) => {
    const section = item.setting?.section
    if (!section) return null
    return settingsPages.has(section)
      ? `${t('screen.settings')} › ${t(`settings.${section as SettingsSection}`)}`
      : t('screen.settings')
  }

  const close = () => {
    setPreview(null)
    setRecording(null)
    setOpen(false)
  }

  const rows = useMemo<Row[]>(() => {
    const offered = (commands ?? []).filter((item) => account?.userId || !paletteOf(item).account)
    const all: Listed[] = offered.filter((item) => paletteOf(item).listed).map((item) => ({ item }))
    for (const item of offered) {
      const kind = paletteOf(item).picks
      if (!kind) continue
      const title = pickTitles[item.id]
      all.push({ item, picker: { kind, ...(title ? { title } : {}) } })
    }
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
      const wanted = searchable(needle)
      const matchOf = (row: Listed) => {
        const title = titleOf(row.item, row.picker)
        const where = row.shortcut
          ? t('settings.shortcuts')
          : (locationOf(row.item) ?? t(groupTitles[paletteOf(row.item).group]))
        const path = searchable(`${where} ${title}`)
        const at = path.indexOf(wanted)
        if (at >= 0) return { score: 1000 - at, at: [] as number[] }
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

  const choicesOf = (item: CommandListItem | null, filter: string) =>
    (item?.options ?? []).filter((value) =>
      valueLabel(item!, value).toLowerCase().includes(filter.trim().toLowerCase()),
    )
  const shownChoices = choicesOf(options, text)
  const picks = useMemo(() => {
    if (!picking) return []
    const items =
      (picking.picker.kind === 'deck'
        ? decks
        : picking.picker.kind === 'topic'
          ? topics
          : picking.picker.kind === 'preset'
            ? presets?.map((preset) => ({ id: preset.id, path: preset.name }))
            : noteTypes
                ?.filter((type) => !type.builtIn)
                .map((type) => ({ id: type.id, path: type.name }))) ?? []
    const needle = searchable(text)
    if (!needle) return items.map((item) => ({ id: item.id, path: item.path }))
    return items
      .map((item) => ({ id: item.id, path: item.path, match: fuzzy(item.path, needle) }))
      .filter((item) => item.match !== null)
      .toSorted((a, b) => b.match!.score - a.match!.score)
      .map(({ id, path }) => ({ id, path }))
  }, [picking, decks, topics, presets, noteTypes, text])
  const count = options ? shownChoices.length : picking ? picks.length : typing ? 0 : rows.length
  // Set with the change, not after it, so the preview never shows another value in between.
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
  useEffect(() => {
    const key = options ? settingKey(options) : null
    const value = shownChoices[active]
    if (!key?.startsWith('appearance.')) return
    if (value === undefined) run('ui.settingPreview.clear')
    else run('ui.settingPreview.set', { key, value })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option highlighted
  }, [options, active, text])

  const previewing = !!options && !!settingKey(options)?.startsWith('appearance.')
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    setPeeking(false)
    if (!open || !previewing) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Shift') setPeeking(true)
      else if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') setPeeking(false)
    }
    const onKeyUp = (event: globalThis.KeyboardEvent) => {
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
  const askAboutText = () => {
    const asked = text.trim()
    if (!askAi || !asked || options || picking || typing) return
    close()
    askAi.ask(asked)
  }
  useUiAction('settingPreview.set', ({ key, value }) => setPreview({ key, value }))
  useUiAction('settingPreview.clear', () => setPreview(null))

  const remember = (id: string) =>
    saveView('palette.recent', [id, ...recent.filter((other) => other !== id)].slice(0, 5))

  const choose = (row: Row | undefined) => {
    if (!row) return
    const { item } = row
    const key = settingKey(item)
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
      setTyping(item)
      setText(typedText(isPercent(item), item.value))
      return
    }
    remember(item.id)
    close()
    const execute = bus.execute as (
      id: string,
      params: undefined,
      options: { actor: 'palette' },
    ) => Promise<unknown>
    execute(item.id, undefined, { actor: 'palette' }).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'unavailable') {
        toast(t('palette.unavailable'))
      } else reportFailure(t, error)
    })
  }
  const apply = (value: JsonValue | undefined) => {
    if (!options || value === undefined) return
    remember(options.id)
    setOpen(false)
    // The preview stays until the value is stored, so nothing flashes back.
    runPicked(options.id, { value })
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setPreview(null))
  }
  const applyTyped = () => {
    if (!typing || !settingKey(typing)) return
    const value = typedValue(isPercent(typing), typing.value, text)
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
    const params = { [`${picker.kind}Id`]: target.id }
    runPicked(item.id, params).catch((error: unknown) => reportFailure(t, error))
  }
  const back = () => {
    run('ui.settingPreview.clear')
    setTyping(null)
    setPicking(null)
    setRecording(null)
    setOptions(null)
    setText('')
    setActive(0)
    input.current?.focus()
  }

  useEffect(() => {
    if (!recording || !open) return
    let saving = false
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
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

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((i) => Math.min(count - 1, i + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => Math.max(0, i - 1))
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      askAboutText()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (options) apply(shownChoices[active])
      else if (typing) applyTyped()
      else if (picking) pick(picks[active])
      else choose(rows[active])
    } else if (event.key === forward && !options && !typing && !picking && text === '') {
      const row = rows[active]
      if (row && (row.picker || row.shortcut || settingKey(row.item))) {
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
  }

  return {
    open,
    text,
    active,
    setActive,
    options,
    typing,
    picking,
    recording,
    rows,
    picks,
    shownChoices,
    count,
    previewing,
    peeking,
    rtl,
    canAsk: !!askAi,
    list,
    input,
    titleOf,
    locationOf,
    valueLabel,
    close,
    back,
    filterBy,
    choose,
    apply,
    pick,
    askAboutText,
    onInputKey,
  }
}
