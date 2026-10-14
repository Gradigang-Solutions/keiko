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
import { accents, type AccentName } from '@keiko/tokens'
import { cn } from 'cn'
import { Check, ChevronRight, CornerDownLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { setPreview } from '@/lib/preview'
import { useQuery } from '@/lib/read'
import { saveView, useView } from '@/lib/views'

/**
 * Commands the palette doesn't list though they run without params: the palette's and search's
 * own steps, and what only makes sense on one screen or inside a flow.
 */
const notListed = new Set([
  'ui.palette.open',
  'ui.palette.close',
  'ui.search.close',
  'ui.search.result.open',
  'ui.search.filter.set',
  'ui.settingPreview.clear',
  'onboarding.complete',
  'onboarding.skip',
  'settings.general.onboarded.set',
])
/** `ui.*` commands that act anywhere (the others act on one screen's state). */
const anywhere = new Set([
  'ui.newCard.open',
  'ui.newDeck.open',
  'ui.newTopic.open',
  'ui.import.open',
  'ui.search.open',
])

type Group = 'recent' | 'navigate' | 'create' | 'review' | 'app' | 'sync' | 'settings'
const groupTitles: Record<Group, MessageKey> = {
  recent: 'palette.recent',
  navigate: 'palette.navigate',
  create: 'palette.create',
  review: 'palette.review',
  app: 'palette.app',
  sync: 'palette.sync',
  settings: 'screen.settings',
}
const groupOrder: Group[] = ['recent', 'navigate', 'create', 'review', 'app', 'sync', 'settings']

/** A setting's key from its command id (`settings.<key>.set`). */
const settingKey = (id: string) => (id.startsWith('settings.') ? id.slice(9, -4) : null)

/** The Settings page a setting is on. */
const sectionOf: Record<string, SettingsSection> = {
  general: 'general',
  review: 'review',
  appearance: 'appearance',
  sync: 'sync',
}

function groupOf(item: CommandListItem): Group {
  const [namespace] = item.id.split('.')
  if (namespace === 'nav') return 'navigate'
  if (namespace === 'settings') return 'settings'
  if (namespace === 'review') return 'review'
  if (['sync', 'account', 'backup', 'device'].includes(namespace!)) return 'sync'
  if (item.id.startsWith('ui.new') || item.id === 'ui.import.open') return 'create'
  return 'app'
}

/** Whether the palette lists a command (12 · decided: what runs directly, and settings). */
function listed(item: CommandListItem): boolean {
  if (notListed.has(item.id)) return false
  const key = settingKey(item.id)
  // Settings, but not the AI's (they come with `packages/ai`).
  if (key) return !key.startsWith('ai.')
  if (item.params === 'required' || item.flags.includes('D')) return false
  if (item.id.startsWith('ui.')) return anywhere.has(item.id)
  return true
}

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
    if (i === 0 || lower[i - 1] === ' ') score += 2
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
      'appearance.theme': {
        light: 'settings.theme.light',
        dark: 'settings.theme.dark',
        system: 'settings.theme.system',
      },
      'appearance.accent': {
        fuji: 'settings.accent.fuji',
        aiIro: 'settings.accent.aiIro',
        ruri: 'settings.accent.ruri',
        aotake: 'settings.accent.aotake',
      },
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

/** An option's mark: the accent's colour for accents. */
function OptionMark({ settingKey: key, value }: { settingKey: string; value: JsonValue }) {
  if (key === 'appearance.accent' && typeof value === 'string' && value in accents) {
    return (
      <span
        className="size-4 rounded-full"
        style={{ background: accents[value as AccentName].light }}
      />
    )
  }
  return null
}

/**
 * The ⌘P palette (12): every command that runs directly, by kind, with its shortcut; settings
 * with their value, opening their options (Appearance's previewed live as you move); those
 * without options open their Settings page. Recent commands come first.
 */
export function Palette() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const valueLabel = useValueLabel()
  // Into a setting's options is toward the reading direction's end; back is toward its start.
  const rtl = useDirection() === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [options, setOptions] = useState<CommandListItem | null>(null)
  const recent = useView('palette.recent')
  const commands = useQuery('command.list', open ? {} : null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const titleOf = (item: CommandListItem) => {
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
    setOpen(false)
  }

  type Row = { item: CommandListItem; group: Group; at: number[] }
  const rows = useMemo<Row[]>(() => {
    const all = (commands ?? []).filter(listed)
    const needle = text.trim().toLowerCase()
    if (needle) {
      return all
        .map((item) => ({ item, match: fuzzy(titleOf(item), needle) }))
        .filter(
          (row): row is { item: CommandListItem; match: { score: number; at: number[] } } =>
            row.match !== null,
        )
        .toSorted((a, b) => b.match.score - a.match.score)
        .map(({ item, match }) => ({ item, group: groupOf(item), at: match.at }))
    }
    const recentRows = recent
      .map((id) => all.find((item) => item.id === id))
      .filter((item): item is CommandListItem => item !== undefined)
      .map((item) => ({ item, group: 'recent' as const, at: [] }))
    const rest = all
      .filter((item) => !recent.includes(item.id))
      .map((item) => ({ item, group: groupOf(item), at: [] }))
      .toSorted((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group))
    return [...recentRows, ...rest]
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `titleOf` follows the language
  }, [commands, text, recent])

  // In a setting's options: its values, the ones the filter keeps.
  const choicesOf = (item: CommandListItem | null, filter: string) =>
    (item?.options ?? []).filter((value) =>
      valueLabel(settingKey(item?.id ?? '') ?? '', value)
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    )
  const shownChoices = choicesOf(options, text)
  const count = options ? shownChoices.length : rows.length
  // What's highlighted first: the current value among a setting's options (so nothing changes
  // until you move), none when it isn't one of them (a custom accent) and nothing is typed, the
  // first row otherwise. Set with the change, not after it, so the preview never shows another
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
    // Nothing highlighted (a custom accent, before moving): the stored value shows.
    const preview =
      value === undefined
        ? bus.execute('ui.settingPreview.clear')
        : bus.execute('ui.settingPreview.set', { key, value })
    void preview.catch(console.error)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option highlighted
  }, [options, active, text])

  useUiAction('palette.open', () => {
    setText('')
    setActive(0)
    setOptions(null)
    setOpen(true)
  })
  useUiAction('palette.close', close)
  useUiAction('settingPreview.set', ({ key, value }) => setPreview({ key, value }))
  useUiAction('settingPreview.clear', () => setPreview(null))

  const remember = (id: string) =>
    saveView('palette.recent', [id, ...recent.filter((other) => other !== id)].slice(0, 5))

  const choose = (row: Row | undefined) => {
    if (!row) return
    const { item } = row
    const key = settingKey(item.id)
    if (key && item.options) {
      setText('')
      setOptions(item)
      setActive(startOn(item, ''))
      return
    }
    remember(item.id)
    close()
    if (key) {
      // No options to pick from: the setting's page, to type its value.
      const section = sectionOf[key.split('.')[0]!]
      void bus.execute('nav.settings.open', section ? { section } : undefined).catch(console.error)
      return
    }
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
    const execute = bus.execute as (id: string, params: unknown) => Promise<unknown>
    // The preview stays until the value is stored, so nothing flashes back in between.
    execute(options.id, { value })
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setPreview(null))
  }
  const back = () => {
    void bus.execute('ui.settingPreview.clear').catch(console.error)
    setOptions(null)
    setText('')
    setActive(0)
    input.current?.focus()
  }

  return (
    <Dialog open={open} onOpenChange={(on) => !on && close()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0',
          phone
            ? 'inset-0 h-dvh max-w-none translate-0 rounded-none border-0 pt-[env(safe-area-inset-top)]'
            : 'top-24 max-h-[min(720px,calc(100dvh-8rem))] translate-y-0 sm:max-w-[640px]',
        )}
        onEscapeKeyDown={(event) => {
          if (options) {
            event.preventDefault()
            back()
          }
        }}
      >
        <DialogTitle className="sr-only">{t('palette.title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('palette.placeholder')}</DialogDescription>
        <div className="flex h-[58px] shrink-0 items-center gap-3 border-b border-line-soft px-5">
          <span className="font-mono text-[18px] text-brand-text">{'>'}</span>
          {options && (
            <button
              type="button"
              className="flex shrink-0 items-center gap-1 rounded-md bg-pane px-2 py-1 text-[13px] text-ink-2"
              onClick={back}
            >
              {titleOf(options)}
              <ChevronRight className="size-3.5 rtl:-scale-x-100" />
            </button>
          )}
          <input
            ref={input}
            autoFocus
            dir="auto"
            value={text}
            placeholder={options ? t('palette.filter') : t('palette.placeholder')}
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
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (options) apply(shownChoices[active])
                else choose(rows[active])
              } else if (event.key === forward && !options && text === '') {
                const row = rows[active]
                if (row && settingKey(row.item.id) && row.item.options) {
                  event.preventDefault()
                  choose(row)
                }
              } else if (
                (event.key === backward || event.key === 'Backspace') &&
                options &&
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
          {options ? (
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
                <div key={`${row.group}:${row.item.id}`}>
                  {heading && (
                    <div className="px-3 pt-3 pb-1.5 text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                      {t(groupTitles[row.group])}
                    </div>
                  )}
                  <PaletteRow
                    active={i === active}
                    onHover={() => setActive(i)}
                    onClick={() => choose(row)}
                    title={<Letters text={titleOf(row.item)} at={row.at} />}
                    detail={locationOf(row.item)}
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
                        {row.item.keys && <Shortcut keys={row.item.keys} />}
                        {key && row.item.options && (
                          <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
                        )}
                      </>
                    }
                  />
                </div>
              )
            })
          )}
          {count === 0 && (
            <p className="px-3 py-10 text-center text-[14px] text-ink-4">{t('palette.nothing')}</p>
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
              {options ? t('palette.apply') : t('palette.run')}
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>{(options ? !rtl : rtl) ? '←' : '→'}</Kbd>
              {options ? t('palette.back') : t('palette.openOptions')}
            </span>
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
