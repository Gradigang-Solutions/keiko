import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'

const DAY = 86_400_000

export function FilesMeasured({ at, onDone }: { at: number | null; onDone: () => void }) {
  const t = useT()
  const format = useFormat()
  const now = useMinute() * 60_000
  const { bus } = useDevice()
  const [running, setRunning] = useState(false)
  const run = () => {
    setRunning(true)
    bus
      .execute('admin.files.collect')
      .then(onDone)
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setRunning(false))
  }
  const when =
    at === null
      ? null
      : format.date(
          at,
          now - at < DAY
            ? { hour: '2-digit', minute: '2-digit' }
            : { day: 'numeric', month: 'short' },
        )
  return (
    <span className="flex items-center gap-2">
      <span className="text-meta text-ink-3">
        {when === null ? t('admin.notMeasured') : t('admin.measuredAt', { time: when })}
      </span>
      <Button variant="outline" size="xs" disabled={running} onClick={run}>
        <RefreshCw className={cn(running && 'animate-spin')} />
        {t('admin.update')}
      </Button>
    </span>
  )
}
