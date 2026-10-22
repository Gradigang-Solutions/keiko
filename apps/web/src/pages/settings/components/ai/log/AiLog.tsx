import { Button } from '@keiko/ui-web/components/button'
import { useEffect, useState } from 'react'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { BackLink } from '@/shared/ui/page/BackLink'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/shared/lib/device/errors'
import { saveFile } from '@/shared/lib/saveFile'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useAsync } from '@/shared/hooks/read/useAsync'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { ranges } from '../../../lib/logFormat'
import { LogTable } from './LogTable'
import { LogTotals } from './LogTotals'
import { Spend } from './Spend'

const LOG_PAGE = 20

export function AiLog() {
  const t = useT()
  const run = useRun()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const phone = usePhone()
  const [range, setRange] = useState<string>('30')
  const days = range === 'all' ? null : Number(range)
  const [page, setPage] = useState(0)
  useEffect(() => setPage(0), [range])
  const log = useLastAnswer(
    useAsync(
      () => bus.query('ai.request.group.list', { days, offset: page * LOG_PAGE, limit: LOG_PAGE }),
      [days, page],
    ),
  )
  const usage = useLastAnswer(useAsync(() => bus.query('ai.usage.get', { days }), [days]))
  const exportLog = async () => {
    try {
      await saveFile(exports, await bus.execute('ai.log.export'))
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {!phone && (
          <BackLink
            label={t('settings.ai')}
            onBack={() => run('nav.settings.open', { section: 'ai' })}
          />
        )}
        <div className="ms-auto flex items-center gap-2">
          <Segmented
            label={t('settings.aiLog')}
            value={range}
            onChange={setRange}
            options={ranges.map((r) => ({ value: String(r.days ?? 'all'), label: t(r.label) }))}
          />
          <Button size="sm" variant="outline" onClick={() => void exportLog()}>
            {t('settings.logExport')}
          </Button>
        </div>
      </div>
      {usage && <LogTotals usage={usage} />}
      {usage && usage.requests > 0 && <Spend cost={usage.cost} asOf={usage.pricesAsOf} />}
      {log && log.total === 0 ? (
        <EmptyNote align="start">{t('settings.logEmpty')}</EmptyNote>
      ) : (
        <LogTable groups={log?.groups} />
      )}
      {log && log.total > LOG_PAGE && (
        <div className="flex items-center justify-end gap-3 text-ui text-ink-3">
          <span className="tabular-nums">
            {t('settings.logPage', {
              from: format.number(log.offset + 1),
              to: format.number(log.offset + log.groups.length),
              total: format.number(log.total),
            })}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t('settings.logNewer')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={log.offset + log.groups.length >= log.total}
            onClick={() => setPage(page + 1)}
          >
            {t('settings.logOlder')}
          </Button>
        </div>
      )}
    </>
  )
}
