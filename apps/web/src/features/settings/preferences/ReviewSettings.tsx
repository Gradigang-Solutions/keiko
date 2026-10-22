import { settingSpecs } from '@keiko/commands'
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { settingDefault } from '@/lib/read/useSettingValue'
import { SettingRow } from '@/components/settings/SettingRow'
import { ParsedInput } from '@/components/forms/ParsedInput'
import { listOf } from '@/components/forms/parse'
import { SettingNumber } from '@/components/settings/SettingNumber'
import { SettingSegmented } from '@/components/settings/SettingSegmented'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useSetting } from '@/components/settings/useSetting'

export function ReviewSettings() {
  const t = useT()
  const [steps, setSteps] = useSetting('review.learningSteps')
  return (
    <>
      <SettingsGroup
        title={t('settings.group.scheduling')}
        caption={t('settings.group.schedulingBody')}
      >
        <SettingRow label={t('settings.scheduler')} description={t('settings.schedulerBody')}>
          <SettingSegmented setting="review.scheduler" label={t('settings.scheduler')} />
        </SettingRow>
        <SettingRow
          label={t('settings.retention')}
          description={t('settings.retentionBody')}
          htmlFor="setting-retention"
        >
          <RetentionSlider />
        </SettingRow>
        <SettingRow
          label={t('settings.learningSteps')}
          description={t('settings.learningStepsBody')}
        >
          {steps && (
            <ParsedInput
              value={steps.join(' ')}
              parse={listOf(settingSpecs['review.learningSteps'].schema)}
              onCommit={(value) => setSteps(value as string[])}
              className="h-8 w-28 text-end font-mono text-ui"
            />
          )}
        </SettingRow>
        <SettingRow label={t('settings.maxInterval')} description={t('settings.maxIntervalBody')}>
          <SettingNumber setting="review.maxInterval" suffix={t('settings.days')} />
        </SettingRow>
        <SettingRow
          label={t('settings.buryRelated')}
          description={t('settings.buryRelatedBody')}
          htmlFor="setting-bury"
        >
          <SettingSwitch id="setting-bury" setting="review.buryRelated" />
        </SettingRow>
        <SettingRow label={t('settings.learnAhead')} description={t('settings.learnAheadBody')}>
          <SettingNumber setting="review.learnAhead" suffix={t('settings.minutes')} />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup
        title={t('settings.group.reviewScreen')}
        caption={t('settings.group.reviewScreenBody')}
      >
        <SettingRow
          label={t('settings.showIntervals')}
          description={t('settings.showIntervalsBody')}
          htmlFor="setting-intervals"
        >
          <SettingSwitch id="setting-intervals" setting="review.showIntervals" />
        </SettingRow>
        <SettingRow
          label={t('settings.autoplayAudio')}
          description={t('settings.autoplayAudioBody')}
          htmlFor="setting-autoplay"
        >
          <SettingSwitch id="setting-autoplay" setting="review.autoplayAudio" />
        </SettingRow>
        <SettingRow label={t('settings.sidePanel')} description={t('settings.sidePanelBody')}>
          <span className="text-ui text-ink-2">{t('settings.overlay')}</span>
          <span className="flex items-center gap-1 text-meta text-ink-4">
            <Lock className="size-3" />
            {t('settings.alwaysOn')}
          </span>
        </SettingRow>
      </SettingsGroup>
    </>
  )
}

const retentionSchema = settingSpecs['review.retention'].schema

function RetentionSlider() {
  const t = useT()
  const format = useFormat()
  const [retention, setRetention] = useSetting('review.retention')
  const [shown, setShown] = useState<number | null>(null)
  useEffect(() => setShown(null), [retention])
  const value = shown ?? retention ?? settingDefault('review.retention')
  const commit = () => {
    if (shown !== null && shown !== retention) setRetention(shown)
  }
  return (
    <>
      <input
        id="setting-retention"
        type="range"
        min={retentionSchema.minValue ?? undefined}
        max={retentionSchema.maxValue ?? undefined}
        step={0.01}
        value={value}
        aria-valuetext={format.percent(value)}
        className="w-40 accent-brand"
        onChange={(event) => setShown(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span
        aria-label={t('settings.retention')}
        className="w-14 rounded-md border border-line px-2 py-1 text-center font-mono text-ui"
      >
        {format.percent(value)}
      </span>
    </>
  )
}
