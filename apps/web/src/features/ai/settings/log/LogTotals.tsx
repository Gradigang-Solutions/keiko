import type { QueryMap } from '@keiko/commands'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { cacheHit } from './logFormat'

/** The range's requests, tokens in and out, and cache hit rate. */
export function LogTotals({ usage }: { usage: QueryMap['ai.usage.get']['result'] }) {
  const t = useT()
  const format = useFormat()
  return (
    <MetricStrip>
      <Metric
        label={t('settings.logRequests')}
        value={format.number(usage.requests)}
        detail={t('settings.logProblems', { errors: usage.errors, stopped: usage.stopped })}
        size="title"
      />
      <Metric label={t('settings.logInput')} value={format.number(usage.input)} size="title" />
      <Metric label={t('settings.logOutput')} value={format.number(usage.output)} size="title" />
      <Metric
        label={t('settings.logCacheHitRate')}
        value={cacheHit(format, usage)}
        detail={t('settings.logCacheDetail', {
          read: format.number(usage.cached),
          written: format.number(usage.cacheWrite),
        })}
        size="title"
      />
    </MetricStrip>
  )
}
