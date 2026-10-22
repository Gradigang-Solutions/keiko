import { flagColors, type FlagColor } from '@keiko/core'
import { Input } from '@keiko/ui-web/components/input'
import { Label } from '@keiko/ui-web/components/label'
import { RadioGroup } from '@keiko/ui-web/components/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useT } from '@/lib/i18n/useT'
import { flagDots } from '@/components/flags'
import { ColorDot } from '@/components/controls/ColorDot'
import { OptionText } from '@/components/forms/OptionText'
import { RadioOption } from '@/components/forms/RadioOption'
import { clampDays, type PresetKind } from './customSession'

export interface PresetFields {
  preset: PresetKind
  days: number
  flag: FlagColor
}

/** Which cards: the preset radios with their hints, then the days or the flag it needs. */
export function SessionPresetPicker({
  value,
  onChange,
}: {
  value: PresetFields
  onChange: (change: Partial<PresetFields>) => void
}) {
  const t = useT()
  const days = clampDays(value.days)
  const presets: { kind: PresetKind; hint: string }[] = [
    { kind: 'due', hint: t('custom.preset.dueHint') },
    { kind: 'forgotten', hint: t('custom.preset.forgottenHint', { days }) },
    { kind: 'ahead', hint: t('custom.preset.aheadHint', { days }) },
    { kind: 'previewNew', hint: t('custom.preset.previewNewHint', { days }) },
    { kind: 'flag', hint: t('custom.preset.flagHint') },
  ]
  return (
    <>
      <RadioGroup
        value={value.preset}
        onValueChange={(preset) => onChange({ preset: preset as PresetKind })}
      >
        {presets.map(({ kind, hint }) => (
          <RadioOption key={kind} value={kind} className="items-start">
            <OptionText title={t(`custom.preset.${kind}`)} body={hint} />
          </RadioOption>
        ))}
      </RadioGroup>
      {(value.preset === 'forgotten' ||
        value.preset === 'ahead' ||
        value.preset === 'previewNew') && (
        <div className="flex items-center gap-2 ps-6">
          <Label htmlFor="custom-days">{t('custom.days')}</Label>
          <Input
            id="custom-days"
            type="number"
            min={1}
            max={365}
            className="w-20"
            value={value.days}
            onChange={(event) => onChange({ days: Number(event.target.value) })}
          />
        </div>
      )}
      {value.preset === 'flag' && (
        <div className="flex items-center gap-2 ps-6">
          <Label>{t('custom.flag')}</Label>
          <Select
            value={value.flag}
            onValueChange={(flag) => onChange({ flag: flag as FlagColor })}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {flagColors.map((color) => (
                <SelectItem key={color} value={color}>
                  <ColorDot color={flagDots[color]} />
                  {t(`flag.${color}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  )
}
