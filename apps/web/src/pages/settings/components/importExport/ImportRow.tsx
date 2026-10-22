import type { QueryMap } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { FileArchive } from 'lucide-react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'

type Import = QueryMap['import.list']['result'][number]

export function ImportRow({
  row,
  onDevice,
  aborting,
  onAbort,
}: {
  row: Import
  onDevice: boolean
  aborting: boolean
  onAbort: () => void
}) {
  const t = useT()
  const run = useRun()
  const format = useFormat()
  const unfinished = row.status === 'running'
  const open = () => run('ui.import.open', { importId: row.id })
  const meta = metaLine([
    format.date(row.startedAt, { day: 'numeric', month: 'short' }),
    t('home.cards', { count: row.totals.cards }),
    unfinished
      ? t('settings.importProgress', { done: row.done.notes, total: row.totals.notes })
      : null,
    unfinished && !onDevice ? t('settings.importElsewhere') : null,
  ])
  const icon = <IconTile icon={<FileArchive />} />
  if (row.status === 'finished')
    return <ItemRow icon={icon} title={row.name} meta={meta} mono chevron onClick={open} />
  return (
    <ItemRow
      icon={icon}
      title={row.name}
      meta={meta}
      mono
      end={
        unfinished ? (
          <span className="flex gap-2">
            {onDevice && (
              <Button size="sm" onClick={open}>
                {t('settings.resume')}
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={aborting} onClick={onAbort}>
              {t('settings.abort')}
            </Button>
          </span>
        ) : (
          <span className="text-ui text-ink-4">{t('settings.aborted')}</span>
        )
      }
    />
  )
}
