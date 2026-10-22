import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { saveView } from '@/lib/screen/views'
import { useResize } from '@/components/sidePanel/useResize'
import { IconButton } from '@/components/buttons/IconButton'
import { ResizeHandle } from '@/components/sidePanel/ResizeHandle'
import { CardEditor } from '../editor/CardEditor'
import { useBrowse } from './state/useBrowse'

/** The editor docked beside the table, for the active card. */
export function DockedEditor() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { shown, cards, results, editor, editorOpen, maximized, toggleMaximized, step } =
    useBrowse()
  const resize = useResize({
    width: editor.width,
    min: 360,
    max: { share: 0.6 },
    edge: 'start',
    label: t('browse.resizeEditor'),
    onResize: (width) => saveView('browse.editor', { ...editor, width }),
  })
  if (!editorOpen || !shown) return null
  const close = () => run('ui.cardEditor.close')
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
        cardId={shown}
        escapeCloses={false}
        onClose={close}
        header={
          <>
            <span className="text-ui text-ink-4">
              {t('browse.position', {
                position: format.number(cards.findIndex((c) => c.id === shown) + 1),
                total: format.number(results?.total ?? 0),
              })}
            </span>
            <IconButton label={t('browse.previous')} size="sm" onClick={() => step(-1)}>
              <ChevronLeft className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t('browse.next')} size="sm" onClick={() => step(1)}>
              <ChevronRight className="rtl:-scale-x-100" />
            </IconButton>
          </>
        }
        controls={
          <>
            <IconButton
              label={t(maximized ? 'browse.restoreEditor' : 'browse.maximizeEditor')}
              size="sm"
              onClick={toggleMaximized}
            >
              {maximized ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
            <IconButton label={t('browse.closeEditor')} size="sm" onClick={close}>
              <X />
            </IconButton>
          </>
        }
      />
    </div>
  )
}
