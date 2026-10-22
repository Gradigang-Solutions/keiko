import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react'
import { CardEditor } from '@/features/editor'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useResize } from '@/components/resize'
import { IconButton } from '@/components/buttons/IconButton'
import { ResizeHandle } from '@/components/sidePanel/ResizeHandle'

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
      {!maximized && <ResizeHandle resize={resize} edge="start" />}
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
            <IconButton label={t('browse.previous')} size="sm" onClick={() => onStep(-1)}>
              <ChevronLeft className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t('browse.next')} size="sm" onClick={() => onStep(1)}>
              <ChevronRight className="rtl:-scale-x-100" />
            </IconButton>
          </>
        }
        controls={
          <>
            <IconButton
              label={t(maximized ? 'browse.restoreEditor' : 'browse.maximizeEditor')}
              size="sm"
              onClick={onMaximize}
            >
              {maximized ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
            <IconButton label={t('browse.closeEditor')} size="sm" onClick={onClose}>
              <X />
            </IconButton>
          </>
        }
      />
    </div>
  )
}
