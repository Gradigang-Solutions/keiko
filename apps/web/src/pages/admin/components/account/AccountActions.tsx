import type { AdminAccountDetail } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAccount } from '@/features/account'

type Action = 'signOut' | 'role' | 'delete'

export function AccountActions({
  account,
  onChange,
}: {
  account: AdminAccountDetail
  onChange: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const self = useAccount().account?.userId === account.userId
  const [asking, setAsking] = useState<Action | null>(null)
  const { userId, name } = account
  const run = (action: Action) => {
    const done =
      action === 'signOut'
        ? bus.execute('admin.account.signOut', { userId }, { confirmed: true }).then(onChange)
        : action === 'role'
          ? bus
              .execute(
                'admin.account.role.set',
                { userId, admin: !account.admin },
                { confirmed: true },
              )
              .then(onChange)
          : bus
              .execute('admin.account.delete', { userId }, { confirmed: true })
              .then(() => bus.execute('nav.admin.open', { tab: 'accounts' }))
    done.catch((error: unknown) => reportFailure(t, error))
  }
  const role = account.admin ? 'removeAdmin' : 'makeAdmin'
  const rows = [
    { action: 'signOut', key: 'signOut', info: 'admin.signOutInfo' },
    { action: 'role', key: role, info: 'admin.roleInfo' },
    { action: 'delete', key: 'delete', info: 'admin.deleteInfo' },
  ] as const
  const asked = rows.find((row) => row.action === asking)
  return (
    <SettingsGroup title={t('admin.manage')} tone="danger">
      {rows.map((row) => (
        <SettingRow key={row.action} label={t(`admin.${row.key}`)} description={t(row.info)}>
          <Button
            variant={row.action === 'delete' ? 'dangerOutline' : 'outline'}
            size="sm"
            disabled={self && row.action !== 'signOut'}
            onClick={() => setAsking(row.action)}
          >
            {t(`admin.${row.key}Button`)}
          </Button>
        </SettingRow>
      ))}
      <Confirm
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asked ? t(`admin.confirm.${asked.key}`, { name }) : ''}
        body={asked ? t(`admin.confirm.${asked.key}Body`) : ''}
        action={asked ? t(`admin.${asked.key}Button`) : ''}
        destructive={asking === 'delete'}
        onConfirm={() => asking && run(asking)}
      />
    </SettingsGroup>
  )
}
