import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingSwitch } from '../SettingSwitch'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useSetting } from '../../hooks/useSetting'
import { useT } from '@/shared/hooks/i18n/useT'
import { settingDefault } from '@/shared/hooks/read/useSettingValue'
import { SyncStatusRow } from './SyncStatusRow'

export function SyncGroup({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const [auto] = useSetting('sync.auto')
  return (
    <SettingsGroup
      title={t('settings.group.sync')}
      {...(signedIn ? {} : { caption: t('settings.syncNeedsAccount') })}
    >
      {signedIn && <SyncStatusRow />}
      <SettingRow
        label={t('setting.sync.auto')}
        description={t('settings.autoBody')}
        htmlFor="sync-auto"
      >
        <SettingSwitch id="sync-auto" setting="sync.auto" disabled={!signedIn} />
      </SettingRow>
      {(auto ?? settingDefault('sync.auto')) && (
        <SettingRow
          label={t('setting.sync.live')}
          description={t('settings.liveBody')}
          htmlFor="sync-live"
        >
          <SettingSwitch id="sync-live" setting="sync.live" disabled={!signedIn} />
        </SettingRow>
      )}
      <SettingRow
        label={t('setting.sync.media')}
        description={t('settings.mediaBody')}
        htmlFor="sync-media"
      >
        <SettingSwitch id="sync-media" setting="sync.media" disabled={!signedIn} />
      </SettingRow>
    </SettingsGroup>
  )
}
