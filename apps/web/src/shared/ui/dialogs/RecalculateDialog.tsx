import type { Progress } from '@keiko/commands'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Progress as ProgressBar } from '@keiko/ui-web/components/progress'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Reach } from '@/shared/hooks/useLongChanges'

export interface Shown {
  reach: Reach
  phase: 'ask' | 'running'
  progress: Progress | null
}

export function RecalculateDialog({
  shown,
  onCancel,
  onConfirm,
}: {
  shown: Shown | null
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useT()
  const format = useFormat()
  const total = shown?.progress?.total
  const done = shown?.progress?.done ?? 0
  return (
    <AlertDialog open={shown !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ;(event.currentTarget as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-default]')
            ?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(shown?.phase === 'running' ? 'recalculate.running' : 'recalculate.title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {shown?.phase === 'running'
              ? t('recalculate.waiting')
              : t('recalculate.body', {
                  cards: shown?.reach.cards ?? 0,
                  decks: shown?.reach.decks ?? 0,
                })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {shown?.phase === 'running' && (
          <div className="flex flex-col gap-1.5">
            <ProgressBar
              // No easing: the work holds the page's thread, and an eased bar lags far behind.
              className="[&>[data-slot=progress-indicator]]:transition-none"
              value={total ? (done / total) * 100 : 0}
              aria-label={t('recalculate.running')}
            />
            <span className="text-ui text-ink-4">
              {total
                ? t('recalculate.progress', { done: format.number(done), total })
                : t('recalculate.starting')}
            </span>
          </div>
        )}
        <AlertDialogFooter>
          <Button
            variant="outline"
            data-default={shown?.phase === 'running' ? '' : undefined}
            onClick={onCancel}
          >
            {t('dialog.cancel')}
            <Kbd>Esc</Kbd>
          </Button>
          {shown?.phase === 'ask' && (
            <Button data-default="" onClick={onConfirm}>
              {t('recalculate.confirm')}
              <Kbd tone="onBrand">↵</Kbd>
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
