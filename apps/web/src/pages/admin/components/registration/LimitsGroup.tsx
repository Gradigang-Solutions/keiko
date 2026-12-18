import type { Registration, SharedFiles, StorageSettings } from '@keiko/data'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'
import { SizeInput } from '../SizeInput'

const sharing = ['full', 'split'] as const

export function LimitsGroup({
  registration,
  storage,
  onChange,
}: {
  registration: Registration
  storage: StorageSettings
  onChange: () => void
}) {
  const t = useT()
  const format = useFormat()
  const run = useAdminRun(onChange)
  const [cap, setCap] = useState(registration.accountCap?.toString() ?? '')
  const commitCap = () => {
    const value = cap.trim() === '' ? null : Number.parseInt(cap, 10)
    if (value !== null && !(value >= 1)) return setCap(registration.accountCap?.toString() ?? '')
    if (value !== registration.accountCap) {
      run('admin.registration.accountCap.set', { accountCap: value })
    }
  }
  return (
    <SettingsGroup title={t('admin.limits')} caption={t('admin.limitsInfo')}>
      <SettingRow
        label={t('admin.accountCap')}
        description={t('admin.accountCapInfo', { count: format.number(registration.accounts) })}
      >
        <Input
          inputMode="numeric"
          aria-label={t('admin.accountCap')}
          placeholder={t('admin.noLimit')}
          value={cap}
          className="w-24 text-end font-mono"
          onChange={(event) => setCap(event.target.value)}
          onBlur={commitCap}
          onKeyDown={(event) => event.key === 'Enter' && commitCap()}
        />
      </SettingRow>
      <SettingRow label={t('admin.storageQuota')} description={t('admin.storageQuotaInfo')}>
        <SizeInput
          bytes={storage.quota}
          label={t('admin.storageQuota')}
          placeholder={t('admin.noLimit')}
          onCommit={(quota) => run('admin.storage.quota.set', { quota })}
        />
      </SettingRow>
      <SettingRow
        label={t('admin.sharedFiles')}
        description={t(`admin.sharedFiles.${storage.sharedFiles}Info`)}
      >
        <Segmented<SharedFiles>
          label={t('admin.sharedFiles')}
          value={storage.sharedFiles}
          options={sharing.map((value) => ({ value, label: t(`admin.sharedFiles.${value}`) }))}
          onChange={(sharedFiles) => run('admin.storage.sharedFiles.set', { sharedFiles })}
        />
      </SettingRow>
    </SettingsGroup>
  )
}
