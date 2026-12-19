import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { StorageBar } from '@/shared/ui/figures/StorageBar'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { CompactRow } from './CompactRow'

export function StorageGroup() {
  const t = useT()
  const format = useFormat()
  const { data: use, reload } = useServiceQuery('account.storage.get', undefined)
  if (!use) return null
  return (
    <SettingsGroup
      title={t('settings.storage')}
      {...(use.limit === null ? {} : { caption: t('settings.storageLimitInfo') })}
      end={
        <span className="font-mono text-meta text-ink-4">
          {use.limit === null
            ? format.bytes(use.usedBytes)
            : t('admin.usedOfLimit', {
                used: format.bytes(use.usedBytes),
                limit: format.bytes(use.limit),
              })}
        </span>
      }
    >
      <div className="flex flex-col gap-3 p-4">
        <StorageBar use={use} />
      </div>
      <CompactRow onDone={reload} />
    </SettingsGroup>
  )
}
