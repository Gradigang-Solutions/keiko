import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { Pill } from '@/components/controls/Pill'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { cacheHit, featureLabels, modelName, type LogGroup } from './logFormat'
import { LogRequestRow } from './LogRequestRow'

/** A group of requests (one chat turn, one explanation…), with its requests when open. */
export function LogGroupRow({
  group,
  open,
  onToggle,
}: {
  group: LogGroup
  open: boolean
  onToggle: () => void
}) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <tbody className="border-b border-line-soft last:border-b-0">
      <tr className="hover:bg-pane/50">
        <td className="px-4 py-2 whitespace-nowrap text-ink-3 tabular-nums">
          {format.date(group.at, {
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </td>
        <td className="px-2 py-2 whitespace-nowrap max-2xl:hidden">
          {t(featureLabels[group.feature])}
        </td>
        <td className="max-w-[360px] px-2 py-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              aria-expanded={open}
              aria-label={t('settings.logShowRequests')}
              className="flex min-w-0 items-center gap-1.5 text-start"
              onClick={onToggle}
            >
              <ChevronRight
                className={cn(
                  'size-3.5 shrink-0 text-ink-4 transition-transform rtl:-scale-x-100',
                  open && 'rotate-90 rtl:rotate-90',
                )}
              />
              <span dir="auto" className="truncate">
                {group.context}
              </span>
              <Pill>{format.number(group.requests.length)}</Pill>
            </button>
            {(group.errors > 0 || group.stopped > 0) && (
              <span className="shrink-0 text-caption text-ink-4">
                {t('settings.logProblems', { errors: group.errors, stopped: group.stopped })}
              </span>
            )}
            {group.opens && group.chatId && (
              <button
                type="button"
                aria-label={t('settings.logOpenChat')}
                title={t('settings.logOpenChat')}
                className="shrink-0 text-brand-text"
                onClick={() => run('nav.ai.open', { chatId: group.chatId! })}
              >
                <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
              </button>
            )}
          </span>
        </td>
        <td className="px-2 py-2 whitespace-nowrap text-ink-3" title={group.model}>
          {modelName(group.model)}
        </td>
        <td className="px-2 py-2 text-end tabular-nums">{format.number(group.usage.input)}</td>
        <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
          {format.number(group.usage.cached)}
        </td>
        <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
          {format.number(group.usage.cacheWrite)}
        </td>
        <td className="px-2 py-2 text-end text-ink-3 tabular-nums">
          {cacheHit(format, group.usage)}
        </td>
        <td className="px-2 py-2 text-end tabular-nums">{format.number(group.usage.output)}</td>
        <td className="px-4 py-2 text-end tabular-nums">{format.usd(group.cost)}</td>
      </tr>
      {open &&
        group.requests.map((request) => <LogRequestRow key={request.id} request={request} />)}
    </tbody>
  )
}
