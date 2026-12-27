import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { cn } from '@keiko/ui-web/lib/utils'
import { Sparkle } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { optionId } from '@/shared/lib/launcherKeys'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { CommandRows } from './CommandRows'
import { PaletteRow } from './PaletteRow'
import type { PaletteState } from '../hooks/state/usePalette'
import { OptionChoices } from './OptionChoices'
import { PALETTE_LIST } from '../lib/groups'

export function PaletteBody({ palette }: { palette: PaletteState }) {
  const t = useT()
  const { text, options, typing, picking, recording } = palette
  const asking = palette.canAsk && text.trim() && !options && !picking && !typing && !recording
  return (
    <div
      ref={palette.list}
      id={PALETTE_LIST}
      role="listbox"
      aria-label={t('palette.title')}
      className="min-h-0 flex-1 overflow-y-auto p-2"
    >
      <PaletteContent palette={palette} />
      {palette.count === 0 && !typing && !recording && (
        <EmptyNote space="roomy" className="px-3">
          {t('palette.nothing')}
        </EmptyNote>
      )}
      {asking && (
        <PaletteRow
          id={optionId(PALETTE_LIST, 'ask')}
          active={false}
          onHover={() => {}}
          onClick={palette.ask}
          icon={<Sparkle className="size-4 text-brand-text" />}
          title={t('palette.askAi', { query: text.trim() })}
          end={<Shortcut keys="Mod+Enter" />}
        />
      )}
    </div>
  )
}

function PaletteContent({ palette }: { palette: PaletteState }) {
  const t = useT()
  const { active, setActive, options, typing, picking, recording, titleOf } = palette
  if (recording)
    return (
      <p className="px-3 py-3 text-ui text-ink-3">
        {t('palette.recording', { command: titleOf(recording) })}
        {recording.keys && (
          <span className="ms-2 inline-flex align-middle">
            <Shortcut keys={recording.keys} />
          </span>
        )}
      </p>
    )
  if (typing) return <TypingHint palette={palette} setting={typing} />
  if (picking)
    return palette.picks.map((target, i) => (
      <PaletteRow
        key={target.id}
        id={optionId(PALETTE_LIST, i)}
        active={i === active}
        onHover={() => setActive(i)}
        onClick={() => palette.pick(target)}
        title={
          <span dir="auto" className={cn(picking.picker.kind === 'topic' && 'font-mono')}>
            {target.path}
          </span>
        }
      />
    ))
  if (options) return <OptionChoices palette={palette} options={options} />
  return <CommandRows palette={palette} />
}

function TypingHint({
  palette: { locationOf, titleOf, valueLabel },
  setting: typing,
}: {
  palette: PaletteState
  setting: NonNullable<PaletteState['typing']>
}) {
  const t = useT()
  return (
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
  )
}
