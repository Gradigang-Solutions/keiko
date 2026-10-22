import type { ComponentProps } from 'react'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { LinkRow, type CommandCall } from '@/shared/ui/rows/LinkRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { SettingSwitch } from '../SettingSwitch'
import { useSetting } from '../../hooks/useSetting'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { menuSections } from '../../lib/sections'

export function SettingsIndex() {
  const t = useT()
  const format = useFormat()
  const [scheduler] = useSetting('review.scheduler')
  const [retention] = useSetting('review.retention')
  const [steps] = useSetting('review.learningSteps')
  const toReview: CommandCall = ['nav.settings.open', { section: 'review' }]
  return (
    <Page layout="phone" top="bar">
      <PageHeader title={t('screen.settings')} />
      <SettingsGroup title={t('settings.group.scheduling')}>
        <LinkRow
          label={t('settings.scheduler')}
          value={scheduler === 'sm2' ? 'SM-2' : 'FSRS'}
          command={toReview}
        />
        <LinkRow
          label={t('settings.retention')}
          value={retention === undefined ? '' : format.percent(retention)}
          command={toReview}
        />
        <LinkRow
          label={t('settings.learningSteps')}
          value={steps?.join(' ') ?? ''}
          command={toReview}
        />
        <SwitchRow label={t('settings.buryRelated')} setting="review.buryRelated" />
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.reviewScreen')}>
        <SwitchRow label={t('settings.showIntervals')} setting="review.showIntervals" />
        <SwitchRow label={t('settings.autoplayAudio')} setting="review.autoplayAudio" />
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.app')}>
        {menuSections
          .filter(({ section }) => section !== 'review' && section !== 'shortcuts')
          .map(({ section, title }) => (
            <LinkRow key={section} label={t(title)} command={['nav.settings.open', { section }]} />
          ))}
      </SettingsGroup>
    </Page>
  )
}

function SwitchRow({
  label,
  setting,
}: {
  label: string
  setting: ComponentProps<typeof SettingSwitch>['setting']
}) {
  return (
    <label className="flex items-center gap-3 px-4 py-3">
      <span className="flex-1 text-lead">{label}</span>
      <SettingSwitch setting={setting} />
    </label>
  )
}
