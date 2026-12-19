import type { AdminOverview } from '@keiko/data'
import { Cylinder } from 'lucide-react'
import { LegendItem } from '@/shared/ui/figures/LegendItem'
import { StackedMeter } from '@/shared/ui/figures/StackedMeter'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { AdminCard } from '../AdminCard'
import { FilesMeasured } from './FilesMeasured'

export function DiskPanel({
  storage,
  disk,
  services,
  onChange,
}: {
  storage: AdminOverview['storage']
  disk: AdminOverview['disk']
  services: AdminOverview['services']
  onChange: () => void
}) {
  const t = useT()
  const format = useFormat()
  const files = storage.files ?? 0
  const ours = files + storage.libraries + storage.mcpCache
  const other = Math.max(0, disk.total - disk.free - ours)
  const parts = [
    { key: 'files', label: t('admin.files'), value: files, swatch: 'bg-brand' },
    { key: 'libraries', label: t('admin.libraries'), value: storage.libraries, swatch: 'bg-amber' },
    { key: 'cache', label: t('admin.mcpCache'), value: storage.mcpCache, swatch: 'bg-ink-4' },
    { key: 'other', label: t('admin.otherData'), value: other, swatch: 'bg-faint' },
    { key: 'free', label: t('admin.free'), value: disk.free, swatch: 'bg-line-soft' },
  ].filter((part) => part.key !== 'other' || part.value > 0)
  return (
    <AdminCard
      icon={<Cylinder />}
      title={t('admin.disk')}
      description={t('admin.diskInfo')}
      end={
        services.files !== 'off' && <FilesMeasured at={services.lastCollect} onDone={onChange} />
      }
    >
      <StackedMeter
        className="h-2.5"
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
    </AdminCard>
  )
}
