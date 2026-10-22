import { Pill } from '@/components/controls/Pill'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { cacheHit, cacheNoteOf, featureLabels, modelName, type LogRequest } from './logFormat'

/** One request in an open group: its time, task, outcome, cache note, tokens and cost. */
export function LogRequestRow({ request }: { request: LogRequest }) {
  const t = useT()
  const format = useFormat()
  return (
    <tr className="bg-pane/40 text-ink-2">
      <td className="py-1.5 ps-8 pe-2 whitespace-nowrap text-ink-3 tabular-nums">
        {format.date(request.at, { timeStyle: 'medium' })}
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap max-2xl:hidden">
        {t(featureLabels[request.feature])}
      </td>
      <td className="px-2 py-1.5 text-ink-3">
        {request.task && (
          <code dir="ltr" className="font-mono text-caption">
            {request.task}
          </code>
        )}
        {request.outcome !== 'done' && (
          <Pill caps className="ms-2" title={request.error}>
            {t(request.outcome === 'error' ? 'settings.logError' : 'settings.logStopped')}
          </Pill>
        )}
        {request.cacheNote && (
          <span className="ms-2 text-meta text-amber" title={JSON.stringify(request.fingerprint)}>
            {cacheNoteOf(t, request.cacheNote)}
          </span>
        )}
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap text-ink-3" title={request.model}>
        {modelName(request.model)}
      </td>
      <td className="px-2 py-1.5 text-end tabular-nums">{format.number(request.usage.input)}</td>
      <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
        {format.number(request.usage.cached)}
      </td>
      <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
        {format.number(request.usage.cacheWrite ?? 0)}
      </td>
      <td className="px-2 py-1.5 text-end text-ink-3 tabular-nums">
        {cacheHit(format, request.usage)}
      </td>
      <td className="px-2 py-1.5 text-end tabular-nums">{format.number(request.usage.output)}</td>
      <td className="px-4 py-1.5 text-end text-ink-3 tabular-nums">
        {request.cost === null ? '-' : format.usd(request.cost)}
      </td>
    </tr>
  )
}
