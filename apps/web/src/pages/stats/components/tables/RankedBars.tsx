import { cn } from '@keiko/ui-web/lib/utils'
import type { Pages } from '@/shared/hooks/read/usePages'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { Meter } from '@/shared/ui/figures/Meter'
import { useStatsCard } from '../../hooks/useStatsCard'

export interface RankedRow {
  key: string
  name: string
  share: number
  value: string
  fill?: string
  warn?: boolean
  onOpen: () => void
}

export function RankedBars({
  rows,
  pages,
}: {
  rows: readonly RankedRow[]
  pages: Pages<unknown> | undefined
}) {
  const { card } = useStatsCard()
  return (
    <div className="-mx-5 min-h-0 overflow-y-auto">
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-5 py-1.5 text-start text-ui hover:bg-pane"
              onClick={row.onOpen}
            >
              <span dir="auto" className="w-2/5 shrink-0 truncate text-ink-2">
                {row.name}
              </span>
              <Meter
                value={row.share}
                fill={row.fill ?? 'bg-brand'}
                height="thick"
                round="full"
                className="flex-1"
              />
              <span
                className={cn(
                  'w-20 shrink-0 text-end font-mono text-meta whitespace-nowrap',
                  row.warn ? 'text-amber' : 'text-ink-3',
                )}
              >
                {row.value}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {pages && !card.rows && <ShowMore pages={pages} />}
    </div>
  )
}
