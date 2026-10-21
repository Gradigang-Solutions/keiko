import { Button } from '@keiko/ui-web/components/button'
import { cn } from 'cn'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import type { Pages } from '@/lib/read'

/**
 * The foot of a list read a page at a time (`usePages`): how many of its rows show, and Show
 * more for the next page. Nothing once every row shows.
 */
export function ShowMore({ pages, className }: { pages: Pages<unknown>; className?: string }) {
  const t = useT()
  const format = useFormat()
  if (!pages.more) return null
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-3 py-3 text-[12.5px] text-ink-4',
        className,
      )}
    >
      <span className="tabular-nums">
        {t('list.showing', {
          shown: format.number(pages.rows.length),
          total: format.number(pages.total),
        })}
      </span>
      <Button size="sm" variant="outline" onClick={pages.showMore}>
        {t('list.showMore')}
      </Button>
    </div>
  )
}
