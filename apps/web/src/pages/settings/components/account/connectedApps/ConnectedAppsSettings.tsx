import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useAccount } from '@/shared/hooks/useAccount'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { ConnectedAppsGroup } from './ConnectedAppsGroup'
import { McpAddressGroup } from './McpAddressGroup'
import { TimeZoneRow } from './TimeZoneRow'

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
