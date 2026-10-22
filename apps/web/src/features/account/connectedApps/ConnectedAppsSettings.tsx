import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useAccount } from '@/lib/account/useAccount'
import { useT } from '@/lib/i18n/useT'
import { useServiceQuery } from '@/lib/read/useServiceQuery'
import { ConnectedAppsGroup } from './ConnectedAppsGroup'
import { McpAddressGroup } from './McpAddressGroup'
import { TimeZoneRow } from './TimeZoneRow'

/** The connected apps section: the address, the apps, and their time zone. */
export function ConnectedAppsSettings() {
  const t = useT()
  const { signedIn, known } = useAccount()
  const listed = useServiceQuery('connection.list', known && signedIn ? undefined : null)
  return (
    <>
      {known &&
        (signedIn ? (
          <>
            <McpAddressGroup endpoint={listed.data?.endpoint} failed={listed.failed} />
            <ConnectedAppsGroup connections={listed.data?.connections} onChange={listed.reload} />
          </>
        ) : (
          <SettingsGroup title={t('settings.group.connect')}>
            <SettingRow
              label={t('settings.signedOut')}
              description={t('settings.connectSignedOut')}
            />
          </SettingsGroup>
        ))}
      <SettingsGroup title={t('settings.group.connectedTime')}>
        <TimeZoneRow />
      </SettingsGroup>
    </>
  )
}
