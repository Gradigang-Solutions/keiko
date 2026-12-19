import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { LegendItem } from './LegendItem'
import { StackedMeter } from './StackedMeter'

export interface StorageUse {
  libraryBytes: number
  fileBytes: number | null
  usedBytes: number
  limit: number | null
}

export function StorageBar({ use }: { use: StorageUse }) {
  const t = useT()
  const format = useFormat()
  const parts = [
    { key: 'library', label: t('admin.library'), value: use.libraryBytes, swatch: 'bg-brand' },
    {
      key: 'files',
      label: t('admin.files'),
      value: use.usedBytes - use.libraryBytes,
      swatch: 'bg-green',
    },
    ...(use.limit === null
      ? []
      : [
          {
            key: 'free',
            label: t('admin.free'),
            value: Math.max(0, use.limit - use.usedBytes),
            swatch: 'bg-line-soft',
          },
        ]),
  ]
  return (
    <>
      <StackedMeter
        segments={parts.map(({ key, value, swatch }) => ({ key, value, className: swatch }))}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-3">
        {parts.map((part) => (
          <LegendItem
            key={part.key}
            swatch={part.swatch}
            label={part.label}
            value={part.key === 'files' && use.fileBytes === null ? '–' : format.bytes(part.value)}
          />
        ))}
      </div>
    </>
  )
}
