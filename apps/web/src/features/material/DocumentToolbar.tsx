import { cn } from 'cn'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  ListTree,
  Minus,
  Plus,
  Search,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { SidePanelToggle } from '@/components/SidePanel'
import { useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import type { useSidePanel } from '@/features/topics'
import type { ViewedDocument } from './DocumentViewer'

export function DocumentToolbar({
  doc,
  page,
  pages,
  zoom,
  panel,
  go,
  zoomBy,
  toggleHighlights,
  openOriginal,
}: {
  doc: ViewedDocument
  page: number
  pages: number
  zoom: number
  panel: ReturnType<typeof useSidePanel>
  go: (page: number) => void
  zoomBy: (step: 1 | -1) => void
  toggleHighlights: () => void
  openOriginal: () => void
}) {
  const t = useT()
  const run = useRun()
  const format = useFormat()
  const phone = usePhone()
  return (
    <div
      className={cn(
        'flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-3 sm:px-4',
        !phone && !panel.open && 'sm:ps-2',
      )}
    >
      {!phone && !panel.open && <SidePanelToggle label={t('topic.showTree')} peek={panel.peek} />}
      <button
        type="button"
        className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] text-ink-3 hover:bg-pane max-sm:text-brand-text"
        onClick={() => run('nav.topic.open', { topicId: doc.topicId })}
      >
        <ArrowLeft className="size-4 rtl:-scale-x-100" />
        {t('screen.topic')}
      </button>
      {!phone && (
        <span className="flex min-w-0 items-center gap-2 border-s border-line-soft ps-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-red/10 text-red">
            <FileText className="size-3.5" />
          </span>
          <span dir="auto" className="truncate text-[13.5px] font-medium">
            {doc.title}
          </span>
        </span>
      )}
      {phone && (
        <span className="min-w-0 flex-1 truncate text-center text-[14px] font-medium">
          {t('doc.pageShort', { page })}
        </span>
      )}
      <div className="ms-auto flex items-center gap-1">
        {!phone && (
          <>
            <IconButton
              label={t('doc.previousPage')}
              disabled={page <= 1}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft className="rtl:-scale-x-100" />
            </IconButton>
            <PageField page={page} pages={pages} onGo={go} />
            <IconButton
              label={t('doc.nextPage')}
              disabled={pages === 0 || page >= pages}
              onClick={() => go(page + 1)}
            >
              <ChevronRight className="rtl:-scale-x-100" />
            </IconButton>
            <span className="mx-1 h-5 border-s border-line-soft" />
            <IconButton label={t('doc.zoomOut')} onClick={() => zoomBy(-1)}>
              <Minus />
            </IconButton>
            <span className="w-11 text-center font-mono text-[12px]">{format.percent(zoom)}</span>
            <IconButton label={t('doc.zoomIn')} onClick={() => zoomBy(1)}>
              <Plus />
            </IconButton>
          </>
        )}
        <IconButton label={t('doc.search')} onClick={() => run('ui.doc.search.set')}>
          <Search />
        </IconButton>
        {phone ? (
          <IconButton label={t('doc.highlights')} onClick={toggleHighlights}>
            <ListTree />
          </IconButton>
        ) : (
          <>
            <IconButton label={t('doc.openOriginal')} onClick={openOriginal}>
              <ExternalLink />
            </IconButton>
            <IconButton label={t('doc.highlights')} onClick={toggleHighlights}>
              <ListTree />
            </IconButton>
          </>
        )}
      </div>
    </div>
  )
}

export function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-pane hover:text-ink-1 disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function PageField({
  page,
  pages,
  onGo,
}: {
  page: number
  pages: number
  onGo: (page: number) => void
}) {
  const t = useT()
  const [text, setText] = useState(String(page))
  useEffect(() => setText(String(page)), [page])
  return (
    <form
      className="flex items-center gap-1.5 text-[13px] text-ink-3"
      onSubmit={(event) => {
        event.preventDefault()
        const n = Number(text)
        if (Number.isInteger(n)) onGo(n)
        else setText(String(page))
      }}
    >
      <input
        inputMode="numeric"
        aria-label={t('doc.page')}
        value={text}
        className="h-8 w-11 rounded-md border border-line bg-surface text-center font-mono text-[12.5px] outline-none focus:border-brand/60"
        onChange={(event) => setText(event.target.value)}
        onBlur={() => setText(String(page))}
      />
      <span className="font-mono text-[12.5px]">/ {pages || '–'}</span>
    </form>
  )
}
