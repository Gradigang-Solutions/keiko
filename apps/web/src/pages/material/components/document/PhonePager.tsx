import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useT } from '@/shared/hooks/i18n/useT'
import { useHighlights } from '../../hooks/useHighlights'

export function PhonePager({
  materialId,
  page,
  pages,
  go,
}: {
  materialId: string
  page: number
  pages: number
  go: (page: number) => void
}) {
  const t = useT()
  const { highlights, made } = useHighlights(materialId)
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-t border-line-soft px-4 text-ui text-ink-3">
      <IconButton size="sm" label={t('doc.previousPage')} onClick={() => go(page - 1)}>
        <ChevronLeft className="rtl:-scale-x-100" />
      </IconButton>
      <span className="font-mono">
        {page} / {pages || '–'}
      </span>
      <IconButton size="sm" label={t('doc.nextPage')} onClick={() => go(page + 1)}>
        <ChevronRight className="rtl:-scale-x-100" />
      </IconButton>
      <span className="ms-auto">
        {t('doc.highlightSummary', { highlights: highlights.length, cards: made })}
      </span>
    </div>
  )
}
