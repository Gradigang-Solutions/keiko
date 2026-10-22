import { presetSettings, type EffectiveDeckSettings } from '@keiko/core'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { ParsedInput } from '@/components/forms/ParsedInput'
import { listOf, numberOf } from '@/components/forms/parse'
import { StudySettingRow } from './StudySettingRow'
import type { Own, SetStudySetting, StudyKey } from './settingsDraft'

/** Steps, the longest interval, and FSRS's weights or SM-2's factors. */
export function AdvancedStudySettings({
  effective,
  own,
  onSet,
}: {
  effective: EffectiveDeckSettings
  own: Own
  onSet: SetStudySetting
}) {
  const t = useT()
  const format = useFormat()
  const row = { own, onSet }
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
      <StudySettingRow name="learningSteps" label={t('settings.learningSteps')} {...row}>
        <ParsedInput
          value={effective.learningSteps.join(' ')}
          parse={listOf(presetSettings.shape.learningSteps)}
          className="h-8 w-32 font-mono text-ui"
          onCommit={(v) => onSet('learningSteps', v)}
        />
      </StudySettingRow>
      <StudySettingRow name="relearningSteps" label={t('settings.relearningSteps')} {...row}>
        <ParsedInput
          value={effective.relearningSteps.join(' ')}
          parse={listOf(presetSettings.shape.relearningSteps)}
          className="h-8 w-32 font-mono text-ui"
          onCommit={(v) => onSet('relearningSteps', v)}
        />
      </StudySettingRow>
      <StudySettingRow name="maxInterval" label={t('settings.maxInterval')} {...row}>
        <ParsedInput
          value={String(effective.maxInterval)}
          parse={numberOf(presetSettings.shape.maxInterval)}
          onCommit={(v) => onSet('maxInterval', v)}
          suffix={t('settings.days')}
        />
      </StudySettingRow>
      {effective.scheduler === 'fsrs' ? (
        <StudySettingRow name="fsrsWeights" label={t('settings.fsrsWeights')} {...row}>
          <ParsedInput
            value={(effective.fsrsWeights ?? []).join(', ')}
            parse={listOf(presetSettings.shape.fsrsWeights, Number)}
            className="h-8 w-56 font-mono text-caption"
            placeholder={t('settings.fsrsDefaults')}
            onCommit={(v) => onSet('fsrsWeights', v)}
          />
        </StudySettingRow>
      ) : (
        sm2.map(([key, label]) => (
          <StudySettingRow key={key} name={key} label={label} {...row}>
            <ParsedInput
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
