import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { useAdminRun } from '../../hooks/useAdminRun'
import { SizeInput } from '../SizeInput'

export function StorageGroup({ onChange }: { onChange: () => void }) {
  const t = useT()
  const { data: storage, reload } = useServiceQuery('admin.storage.get', undefined)
  const run = useAdminRun(() => {
    reload()
    onChange()
  })
  if (!storage) return null
  return (
    <SettingsGroup title={t('admin.storage')} caption={t('admin.limitsInfo')}>
      <SettingRow label={t('admin.storageQuota')} description={t('admin.storageQuotaInfo')}>
        <SizeInput
          bytes={storage.quota}
          label={t('admin.storageQuota')}
          placeholder={t('admin.noLimit')}
          onCommit={(quota) => run('admin.storage.quota.set', { quota })}
        />
      </SettingRow>
    </SettingsGroup>
  )
}
