import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Pages } from '@/shared/hooks/read/usePages'

export function ShowMore({ pages, className }: { pages: Pages<unknown>; className?: string }) {
  const t = useT()
  const format = useFormat()
  if (!pages.more) return null
  return (
    <div
      className={cn('flex items-center justify-center gap-3 py-3 text-ui text-ink-4', className)}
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
