import type { AdminAccountDetail } from '@keiko/data'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'
import { SizeInput } from '../SizeInput'

const kinds = ['default', 'unlimited', 'custom'] as const
type Kind = (typeof kinds)[number]

export function AccountQuota({
  account,
  onChange,
}: {
  account: AdminAccountDetail
  onChange: () => void
}) {
  const t = useT()
  const run = useAdminRun(onChange)
  const { userId, quota } = account
  const kind: Kind = typeof quota === 'number' ? 'custom' : quota
  const pick = (next: Kind) =>
    run('admin.account.quota.set', {
      userId,
      quota: next === 'custom' ? (account.limit ?? account.usedBytes) : next,
    })
  return (
    <SettingsGroup title={t('admin.storageLimit')}>
      <SettingRow label={t('admin.storageLimit')} description={t('admin.storageLimitInfo')}>
        <Segmented<Kind>
          label={t('admin.storageLimit')}
          value={kind}
          options={kinds.map((value) => ({ value, label: t(`admin.quota.${value}`) }))}
          onChange={pick}
        />
      </SettingRow>
      {typeof quota === 'number' && (
        <SettingRow label={t('admin.quota.custom')}>
          <SizeInput
            key={quota}
            bytes={quota}
            label={t('admin.storageLimit')}
            placeholder="0"
            onCommit={(bytes) =>
              run('admin.account.quota.set', { userId, quota: bytes ?? 'default' })
            }
          />
        </SettingRow>
      )}
    </SettingsGroup>
  )
}
