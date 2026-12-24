import { useT } from '@/shared/hooks/i18n/useT'
import type { ItemImpact } from '../../../lib/types'

export function Problems({ items }: { items: readonly ItemImpact[] }) {
  const t = useT()
  const included = items.filter((item) => item.status === 'accepted')
  const failing = included.filter((item) => item.error).length
  const removed = included.reduce((sum, item) => sum + (item.note?.cardsRemoved ?? 0), 0)
  if (failing === 0 && removed === 0) return null
  return (
    <span className="flex flex-wrap gap-x-2.5 ps-7 text-ui text-red">
      {failing > 0 && <span>{t('ask.deck.failing', { count: failing })}</span>}
      {removed > 0 && <span>{t('ask.note.removesCards', { count: removed })}</span>}
    </span>
  )
}
