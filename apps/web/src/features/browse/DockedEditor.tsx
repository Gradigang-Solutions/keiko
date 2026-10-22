import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react'
import { CardEditor } from '@/features/editor'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useResize } from '@/components/resize'

export function DockedEditor({
  cardId,
  width,
  maximized,
  position,
  total,
  onStep,
  onResize,
  onMaximize,
  onClose,
}: {
  cardId: string
  width: number
  maximized: boolean
  position: number
  total: number
  onStep: (by: 1 | -1) => void
  onResize: (width: number) => void
  onMaximize: () => void
  onClose: () => void
}) {
  const t = useT()
  const format = useFormat()
  const resize = useResize({
    width,
    min: 360,
    max: { share: 0.6 },
    edge: 'start',
    label: t('browse.resizeEditor'),
    onResize,
  })
  return (
    <div
      ref={resize.panel}
      className={cn(
        'relative flex min-h-0 shrink-0 flex-col border-s border-line bg-surface',
        maximized && 'flex-1',
      )}
      style={maximized ? undefined : { width: resize.width }}
    >
      {!maximized && (
        <div
          {...resize.separator}
          className={cn(
            'absolute inset-y-0 -start-1 z-10 w-2 cursor-col-resize outline-none hover:bg-brand/20 focus-visible:bg-brand/20',
            resize.dragging && 'bg-brand/20',
          )}
        />
      )}
      <CardEditor
        cardId={cardId}
        escapeCloses={false}
        onClose={onClose}
        header={
          <>
            <span className="text-ui text-ink-4">
              {t('browse.position', {
                position: format.number(position),
                total: format.number(total),
              })}
            </span>
            <button
              type="button"
              aria-label={t('browse.previous')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={() => onStep(-1)}
            >
              <ChevronLeft className="size-4 rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              aria-label={t('browse.next')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={() => onStep(1)}
            >
              <ChevronRight className="size-4 rtl:-scale-x-100" />
            </button>
          </>
        }
        controls={
          <>
            <button
              type="button"
              aria-label={t(maximized ? 'browse.restoreEditor' : 'browse.maximizeEditor')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={onMaximize}
            >
              {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
            <button
              type="button"
              aria-label={t('browse.closeEditor')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={onClose}
            >
              <X className="size-4" />
            </button>
          </>
        }
      />
    </div>
  )
}
