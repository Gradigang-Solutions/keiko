import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/shared/hooks/i18n/useT'

export function SaveBar({
  edits,
  subdecks,
  phone,
  onDiscard,
  onSave,
}: {
  edits: number
  subdecks: number
  phone: boolean
  onDiscard: () => void
  onSave: () => void
}) {
  const t = useT()
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 flex items-center gap-2 border-t border-line bg-surface py-2.5 shadow-overlay',
        phone ? '-mx-4 -mb-4 px-4' : '-mx-5 -mb-4.5 rounded-b-xl px-5',
      )}
    >
      <div role="status" className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5 text-ui font-semibold">
          <span className="size-2 shrink-0 rounded-full bg-amber" />
          {t('decks.unsaved', { count: edits })}
        </span>
        <span className="ps-3.5 text-meta text-ink-3">{t('decks.scope', { count: subdecks })}</span>
      </div>
      <Button variant="ghost" size={phone ? 'lg' : 'sm'} onClick={onDiscard}>
        {t('decks.discard')}
      </Button>
      <Button size={phone ? 'lg' : 'sm'} onClick={onSave}>
        {t('decks.saveSettings')}
      </Button>
    </div>
  )
}
