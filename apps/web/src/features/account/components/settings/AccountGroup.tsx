import { Button } from '@keiko/ui-web/components/button'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useAccount } from '../../hooks/useAccount'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSync } from '@/shared/hooks/sync/useSync'
import { Avatar } from '../Avatar'
import { ServerRow } from './ServerRow'

export function AccountGroup() {
  const t = useT()
  const device = useDevice()
  const run = useRun()
  const sync = useSync()
  const { account } = useAccount()
  if (!account?.userId) return null
  const name = account.name || device.library.profile?.name || ''
  const signOut = () =>
    void device.bus
      .execute('account.signOut', undefined, { confirmed: true })
      .then(() => sync.accountChanged())
      .catch((error: unknown) => reportFailure(t, error))
  const editProfile = () => run('ui.profileEditor.open')
  const newKey = () => run('ui.recoveryKey.replace')
  return (
    <SettingsGroup title={t('settings.group.account')}>
      <div className="flex flex-wrap items-center gap-4 border-b border-line-soft px-4 py-4 sm:px-5">
        <span className="scale-[1.6] p-2">
          <Avatar name={name} image={account.image} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span dir="auto" className="truncate text-lead font-semibold">
            {name}
          </span>
          {account.email && (
            <span dir="auto" className="truncate text-ui text-ink-3">
              {account.email}
            </span>
          )}
          <code dir="ltr" className="truncate text-start font-mono text-meta text-ink-4 select-all">
            {account.userId}
          </code>
        </span>
        <Button variant="outline" size="sm" onClick={editProfile}>
          {t('settings.editProfile')}
        </Button>
      </div>
      <SettingRow label={t('settings.recoveryKey')} description={t('settings.recoveryKeyBody')}>
        <Button variant="outline" size="sm" onClick={newKey}>
          {t('settings.newRecoveryKey')}
        </Button>
      </SettingRow>
      <ServerRow />
      <SettingRow label={t('settings.signOut')} description={t('settings.signOutBody')}>
        <Button variant="outline" size="sm" onClick={signOut}>
          {t('settings.signOut')}
        </Button>
      </SettingRow>
    </SettingsGroup>
  )
}
