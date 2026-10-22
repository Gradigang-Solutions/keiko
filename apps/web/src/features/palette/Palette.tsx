import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { themes, type ThemeId } from '@keiko/tokens'
import { cn } from 'cn'
import { Check, ChevronRight, CornerDownLeft, Sparkle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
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
            ref={palette.input}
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
            onChange={(event) => palette.filterBy(event.target.value)}
            onKeyDown={palette.onInputKey}
          />
          <Kbd>Esc</Kbd>
        </div>
        <div
          ref={palette.list}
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
            <p className="px-3 py-10 text-center text-[14px] text-ink-4">{t('palette.nothing')}</p>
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

function OptionChoices({ palette, options }: { palette: PaletteState; options: CommandListItem }) {
  const t = useT()
  const { active, setActive, shownChoices, titleOf, locationOf, valueLabel, apply } = palette
  return (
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
          icon={<OptionMark settingKey={settingKey(options)!} value={value} />}
          title={valueLabel(options, value)}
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
      {settingKey(options)?.startsWith('appearance.') &&
        shownChoices[active] !== undefined &&
        JSON.stringify(shownChoices[active]) !== JSON.stringify(options.value) && (
          <p className="mx-2 mt-2 rounded-lg border border-line bg-pane/50 px-3 py-2.5 text-[13px] text-ink-2">
            {t('palette.previewing', {
              option: valueLabel(options, shownChoices[active]),
              current: valueLabel(options, options.value),
            })}
          </p>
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
                  {valueLabel(row.item, row.item.value)}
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
