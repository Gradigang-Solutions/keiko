import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { themes, type ThemeId } from '@keiko/tokens'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, ChevronRight, CornerDownLeft, Sparkle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Notice } from '@/components/feedback/Notice'
import { KeyHint } from '@/components/launcher/KeyHint'
import { KeyHints } from '@/components/launcher/KeyHints'
import { LauncherBar } from '@/components/launcher/LauncherBar'
import { LauncherDialog } from '@/components/launcher/LauncherDialog'
import { LauncherHeading } from '@/components/launcher/LauncherHeading'
import { LauncherInput } from '@/components/launcher/LauncherInput'
import { LauncherOption } from '@/components/launcher/LauncherOption'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { groupTitles, settingKey, themeKeys } from './items'
import { usePalette } from './usePalette'

type PaletteState = ReturnType<typeof usePalette>

export function Palette() {
  const t = useT()
  const phone = usePhone()
  const palette = usePalette()
  const {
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
    count,
    previewing,
    peeking,
    rtl,
    titleOf,
    locationOf,
    valueLabel,
    close,
    back,
    pick,
    askAboutText,
  } = palette
  return (
    <LauncherDialog
      open={open}
      onClose={close}
      phone={phone}
      title={t('palette.title')}
      description={t('palette.placeholder')}
      width="palette"
      peek={peeking}
      onEscapeKeyDown={(event) => {
        if (options || typing || picking) {
          event.preventDefault()
          back()
        }
      }}
    >
      <LauncherBar>
        <span className="font-mono text-reading text-brand-text">{'>'}</span>
        {(options ?? typing ?? picking ?? recording) && (
          <button
            type="button"
            className="flex shrink-0 items-center gap-1 rounded-md bg-pane px-2 py-1 text-ui text-ink-2"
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
        <LauncherInput
          ref={palette.input}
          value={text}
          placeholder={
            typing
              ? t('palette.typeValue')
              : options || picking
                ? t('palette.filter')
                : t('palette.placeholder')
          }
          aria-label={t('palette.title')}
          onChange={(event) => palette.filterBy(event.target.value)}
          onKeyDown={palette.onInputKey}
        />
        <Kbd>Esc</Kbd>
      </LauncherBar>
      <div
        ref={palette.list}
        role="listbox"
        aria-label={t('palette.title')}
        className="min-h-0 flex-1 overflow-y-auto p-2"
      >
        {recording ? (
          <p className="px-3 py-3 text-ui text-ink-3">
            {t('palette.recording', { command: titleOf(recording) })}
            {recording.keys && (
              <span className="ms-2 inline-flex align-middle">
                <Shortcut keys={recording.keys} />
              </span>
            )}
          </p>
        ) : typing ? (
          <p className="px-3 py-3 text-ui text-ink-3">
            {t('palette.typing', {
              setting: [locationOf(typing), titleOf(typing)].filter(Boolean).join(' › '),
              current: valueLabel(typing, typing.value),
            })}
            {typing.range && (
              <>
                {' '}
                {t('palette.range', {
                  min: valueLabel(typing, typing.range.min),
                  max: valueLabel(typing, typing.range.max),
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
          <OptionChoices palette={palette} options={options} />
        ) : (
          <CommandRows palette={palette} />
        )}
        {count === 0 && !typing && !recording && (
          <EmptyNote space="roomy" className="px-3">
            {t('palette.nothing')}
          </EmptyNote>
        )}
        {palette.canAsk && text.trim() && !options && !picking && !typing && !recording && (
          <PaletteRow
            active={false}
            onHover={() => {}}
            onClick={askAboutText}
            icon={<Sparkle className="size-4 text-brand-text" />}
            title={t('palette.askAi', { query: text.trim() })}
            end={<Shortcut keys="Mod+Enter" />}
          />
        )}
      </div>
      {!phone && (
        <KeyHints>
          <KeyHint
            keys={
              <>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
              </>
            }
          >
            {options ? t('palette.preview') : t('search.navigate')}
          </KeyHint>
          <KeyHint
            keys={
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
            }
          >
            {options || typing ? t('palette.apply') : t('palette.run')}
          </KeyHint>
          <KeyHint keys={<Kbd>{(options || typing || picking ? !rtl : rtl) ? '←' : '→'}</Kbd>}>
            {options || typing || picking ? t('palette.back') : t('palette.openOptions')}
          </KeyHint>
          {previewing && <KeyHint keys={<Shortcut keys="Shift" />}>{t('palette.peek')}</KeyHint>}
          <KeyHint end>{t('palette.count', { count: rows.length })}</KeyHint>
        </KeyHints>
      )}
    </LauncherDialog>
  )
}

function OptionChoices({ palette, options }: { palette: PaletteState; options: CommandListItem }) {
  const t = useT()
  const { active, setActive, shownChoices, titleOf, locationOf, valueLabel, apply } = palette
  return (
    <>
      <LauncherHeading className="pt-2">
        {[locationOf(options), titleOf(options)].filter(Boolean).join(' › ')}
      </LauncherHeading>
      {shownChoices.map((value, i) => (
        <PaletteRow
          key={JSON.stringify(value)}
          active={i === active}
          onHover={() => setActive(i)}
          onClick={() => apply(value)}
          icon={<OptionMark settingKey={settingKey(options)!} value={value} />}
          title={valueLabel(options, value)}
          end={
            JSON.stringify(value) === JSON.stringify(options.value) ? (
              <span className="flex items-center gap-1.5 text-meta text-ink-3">
                {t('palette.current')}
                <Check className="size-3.5 text-brand-text" />
              </span>
            ) : i === active ? (
              <span className="font-mono text-caption text-ink-4">{options.id}</span>
            ) : null
          }
        />
      ))}
      {settingKey(options)?.startsWith('appearance.') &&
        shownChoices[active] !== undefined &&
        JSON.stringify(shownChoices[active]) !== JSON.stringify(options.value) && (
          <Notice className="mx-2 mt-2">
            {t('palette.previewing', {
              option: valueLabel(options, shownChoices[active]),
              current: valueLabel(options, options.value),
            })}
          </Notice>
        )}
    </>
  )
}

function CommandRows({ palette }: { palette: PaletteState }) {
  const t = useT()
  const phone = usePhone()
  const { text, active, setActive, rows, titleOf, locationOf, valueLabel, choose } = palette
  return rows.map((row, i) => {
    const heading = !text.trim() && (i === 0 || rows[i - 1]!.group !== row.group)
    const key = settingKey(row.item)
    return (
      <div key={`${row.group}:${row.item.id}:${row.picker?.kind ?? ''}:${row.shortcut ? 's' : ''}`}>
        {heading && <LauncherHeading>{t(groupTitles[row.group])}</LauncherHeading>}
        <PaletteRow
          active={i === active}
          onHover={() => setActive(i)}
          onClick={() => choose(row)}
          title={<Letters text={titleOf(row.item, row.picker)} at={row.at} />}
          detail={row.shortcut ? t('settings.shortcuts') : locationOf(row.item)}
          end={
            <>
              {i === active && !phone && (
                <span className="font-mono text-caption text-ink-4">{row.item.id}</span>
              )}
              {key && (
                <span className="text-ui text-ink-3">{valueLabel(row.item, row.item.value)}</span>
              )}
              {row.item.keys && !row.picker && <Shortcut keys={row.item.keys} />}
              {(row.picker || row.shortcut || key) && <ChevronForward />}
            </>
          }
        />
      </div>
    )
  })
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
    <LauncherOption active={active} onHover={onHover} onClick={onClick}>
      {icon}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-body text-ink-1">{title}</span>
        {detail && <span className="truncate text-ui text-ink-4">{detail}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2.5">{end}</span>
    </LauncherOption>
  )
}
