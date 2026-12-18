import type { AdminOverview } from '@keiko/data'
import { LegendItem } from '@/shared/ui/figures/LegendItem'
import { Meter } from '@/shared/ui/figures/Meter'
import { StackedMeter } from '@/shared/ui/figures/StackedMeter'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { AdminCard } from '../AdminCard'

export function StoragePanel({
  storage,
  disk,
}: {
  storage: AdminOverview['storage']
  disk: AdminOverview['disk']
}) {
  const t = useT()
  const format = useFormat()
  const parts = [
    { key: 'libraries', label: t('admin.libraries'), value: storage.libraries, swatch: 'bg-brand' },
    { key: 'files', label: t('admin.files'), value: storage.files ?? 0, swatch: 'bg-green' },
    { key: 'cache', label: t('admin.mcpCache'), value: storage.mcpCache, swatch: 'bg-ink-4' },
  ]
  const used = disk.total - disk.free
  return (
    <AdminCard title={t('admin.storage')} description={t('admin.storageInfo')}>
      <StackedMeter
        segments={parts.map(({ key, value, swatch }) => ({ key, value, className: swatch }))}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-3">
        {parts.map((part) => (
          <LegendItem
            key={part.key}
            swatch={part.swatch}
            label={part.label}
            value={part.key === 'files' && storage.files === null ? '–' : format.bytes(part.value)}
          />
        ))}
      </div>
      {disk.total > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line-soft pt-3">
          <div className="flex justify-between text-meta text-ink-3">
            <span>{t('admin.disk')}</span>
            <span className="font-mono">
              {t('admin.diskUsed', { used: format.bytes(used), total: format.bytes(disk.total) })}
            </span>
          </div>
          <Meter
            value={used / disk.total}
            fill={used / disk.total > 0.9 ? 'bg-amber' : 'bg-ink-3'}
          />
        </div>
      )}
    </AdminCard>
  )
}
