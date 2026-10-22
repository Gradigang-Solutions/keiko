import { SettingRow } from '@/components/settings/SettingRow'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useSetting } from '@/components/settings/useSetting'
import { useT } from '@/lib/i18n/useT'
import { settingDefault } from '@/lib/read/useSettingValue'
import { SyncStatusRow } from './SyncStatusRow'

/** How sync stands, and its switches; they wait for an account. */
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
