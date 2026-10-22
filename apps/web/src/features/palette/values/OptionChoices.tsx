import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { themes, type ThemeId } from '@keiko/tokens'
import { Check } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'
import { Notice } from '@/components/feedback/Notice'
import { LauncherHeading } from '@/components/launcher/LauncherHeading'
import { PaletteRow } from '../PaletteRow'
import type { PaletteState } from '../state/usePalette'
import { sameValue, settingKey, themeKeys } from './values'

/** A setting's options, each with its label and a theme's swatch, and a note while previewing. */
export function OptionChoices({
  palette,
  options,
}: {
  palette: PaletteState
  options: CommandListItem
}) {
  const t = useT()
  const { active, setActive, choices, titleOf, locationOf, valueLabel, apply } = palette
  const highlighted = choices[active]
  return (
    <>
      <LauncherHeading className="pt-2">
        {[locationOf(options), titleOf(options)].filter(Boolean).join(' › ')}
      </LauncherHeading>
      {choices.map((value, i) => (
        <PaletteRow
          key={JSON.stringify(value)}
          active={i === active}
          onHover={() => setActive(i)}
          onClick={() => apply(value)}
          icon={<OptionMark settingKey={settingKey(options)!} value={value} />}
          title={valueLabel(options, value)}
          end={
            sameValue(value, options.value) ? (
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
        highlighted !== undefined &&
        !sameValue(highlighted, options.value) && (
          <Notice className="mx-2 mt-2">
            {t('palette.previewing', {
              option: valueLabel(options, highlighted),
              current: valueLabel(options, options.value),
            })}
          </Notice>
        )}
    </>
  )
}

function OptionMark({ settingKey: key, value }: { settingKey: string; value: JsonValue }) {
  if (!themeKeys.has(key) || typeof value !== 'string' || !(value in themes)) return null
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
