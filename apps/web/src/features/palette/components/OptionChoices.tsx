import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { isKeikoTheme, themes, type ThemeId } from '@keiko/tokens'
import { Check } from 'lucide-react'
import { Fragment } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { optionId } from '@/shared/lib/launcherKeys'
import { Notice } from '@/shared/ui/feedback/Notice'
import { LauncherHeading } from '@/shared/ui/launcher/LauncherHeading'
import { PaletteRow } from './PaletteRow'
import type { PaletteState } from '../hooks/state/usePalette'
import { PALETTE_LIST } from '../lib/groups'
import { sameValue, settingKey, themeKeys } from '../lib/values'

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
        <Fragment key={JSON.stringify(value)}>
          {isKeikoTheme(String(choices[i - 1])) && !isKeikoTheme(String(value)) && (
            <hr className="my-1 border-line-soft" />
          )}
          <PaletteRow
            id={optionId(PALETTE_LIST, i)}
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
        </Fragment>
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
