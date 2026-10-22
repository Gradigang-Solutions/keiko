import { FileArchive } from 'lucide-react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { Panel } from '@/shared/ui/panel/Panel'
import { Section } from '@/shared/ui/panel/Section'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Inspection } from '../../../hooks/useImport'

export function InspectStep({ file, inspection }: { file: File; inspection: Inspection }) {
  const t = useT()
  const format = useFormat()
  const totals = inspection.totals
  return (
    <div className="flex flex-col gap-4 text-body">
      <Panel size="sm" clip="hidden">
        <ItemRow
          icon={<IconTile icon={<FileArchive />} />}
          mono
          title={file.name}
          meta={`${sizeOf(file.size, format)} · ${
            /\.colpkg$/i.test(file.name) ? t('import.collection') : t('import.deckPackage')
          }`}
        />
      </Panel>
      <MetricStrip padding="snug">
        {(
          [
            ['import.notes', totals.notes],
            ['import.cards', totals.cards],
            ['import.reviews', totals.reviews],
            ['import.media', totals.media],
          ] as const
        ).map(([label, value]) => (
          <Metric key={label} size="title" label={t(label)} value={format.number(value)} />
        ))}
      </MetricStrip>
      {totals.media > 0 && (
        <p className="text-ui text-ink-3">
          {t('import.mediaSize', { size: sizeOf(inspection.mediaBytes, format) })}
        </p>
      )}
      <Section title={t('import.noteTypes')} heading="label">
        <span dir="auto" className="text-ink-2">
          {inspection.noteTypes
            .map((type) =>
              type.kind === 'cloze' ? `${type.name} (${t('import.cloze')})` : type.name,
            )
            .join(' · ')}
        </span>
      </Section>
      {inspection.alreadyHere > 0 && (
        <p className="text-ink-2">{t('import.alreadyHere', { count: inspection.alreadyHere })}</p>
      )}
      <p className="text-ink-2">
        {inspection.scheduler === 'fsrs' ? t('import.usedFsrs') : t('import.usedSm2')}
      </p>
      <Section title={t('import.notKept')} heading="label">
        <ul className="list-disc ps-5 text-ink-3">
          {inspection.decks.some((deck) => deck.filtered) && <li>{t('import.notKeptFiltered')}</li>}
          <li>{t('import.notKeptRollover')}</li>
        </ul>
      </Section>
      <p className="rounded-lg bg-brand-soft px-3 py-2.5 text-ui text-ink-2">
        {t('import.dueWarning')}
      </p>
    </div>
  )
}

const sizeOf = (bytes: number, format: ReturnType<typeof useFormat>) =>
  bytes >= 1024 * 1024
    ? `${format.number(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`
    : `${format.number(Math.ceil(bytes / 1024))} KB`
