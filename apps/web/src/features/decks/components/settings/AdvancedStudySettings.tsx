import { presetSettings, type EffectiveDeckSettings } from '@keiko/core'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { ParsedInput } from '@/shared/ui/forms/ParsedInput'
import { listOf, numberOf } from '@/shared/lib/parse'
import { StudySettingRow, type StudyRows } from './StudySettingRow'
import type { StudyKey } from '../../lib/settingsDraft'

export function AdvancedStudySettings({
  effective,
  ...row
}: StudyRows & {
  effective: EffectiveDeckSettings
}) {
  const t = useT()
  const format = useFormat()
  const { onSet } = row
  const before = row.inherited.values
  const sm2: [StudyKey, string][] = [
    ['startingEase', t('settings.startingEase')],
    ['easyBonus', t('settings.easyBonus')],
    ['hardMultiplier', t('settings.hardMultiplier')],
    ['intervalModifier', t('settings.intervalModifier')],
    ['lapseMultiplier', t('settings.lapseMultiplier')],
    ['minimumLapseInterval', t('settings.minimumLapseInterval')],
    ['graduatingInterval', t('settings.graduatingInterval')],
    ['easyInterval', t('settings.easyInterval')],
  ]
  return (
    <>
      <StudySettingRow
        name="learningSteps"
        label={t('settings.learningSteps')}
        inheritedText={before.learningSteps.join(' ')}
        {...row}
      >
        <ParsedInput
          live
          value={effective.learningSteps.join(' ')}
          parse={listOf(presetSettings.shape.learningSteps)}
          className="h-8 w-32 font-mono text-ui"
          onCommit={(v) => onSet('learningSteps', v)}
        />
      </StudySettingRow>
      <StudySettingRow
        name="relearningSteps"
        label={t('settings.relearningSteps')}
        inheritedText={before.relearningSteps.join(' ')}
        {...row}
      >
        <ParsedInput
          live
          value={effective.relearningSteps.join(' ')}
          parse={listOf(presetSettings.shape.relearningSteps)}
          className="h-8 w-32 font-mono text-ui"
          onCommit={(v) => onSet('relearningSteps', v)}
        />
      </StudySettingRow>
      <StudySettingRow
        name="maxInterval"
        label={t('settings.maxInterval')}
        inheritedText={String(before.maxInterval)}
        {...row}
      >
        <ParsedInput
          live
          value={String(effective.maxInterval)}
          parse={numberOf(presetSettings.shape.maxInterval)}
          onCommit={(v) => onSet('maxInterval', v)}
          suffix={t('settings.days')}
        />
      </StudySettingRow>
      {effective.scheduler === 'fsrs' ? (
        <StudySettingRow name="fsrsWeights" label={t('settings.fsrsWeights')} {...row}>
          <ParsedInput
            live
            value={(effective.fsrsWeights ?? []).join(', ')}
            parse={listOf(presetSettings.shape.fsrsWeights, Number)}
            className="h-8 w-56 font-mono text-caption"
            placeholder={t('settings.fsrsDefaults')}
            onCommit={(v) => onSet('fsrsWeights', v)}
          />
        </StudySettingRow>
      ) : (
        sm2.map(([key, label]) => (
          <StudySettingRow
            key={key}
            name={key}
            label={label}
            inheritedText={format.number(before[key] as number)}
            {...row}
          >
            <ParsedInput
              live
              value={format.number(effective[key] as number)}
              parse={numberOf(presetSettings.shape[key])}
              onCommit={(v) => onSet(key, v)}
            />
          </StudySettingRow>
        ))
      )}
    </>
  )
}
