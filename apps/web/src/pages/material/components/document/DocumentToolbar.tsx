import { cn } from '@keiko/ui-web/lib/utils'
import {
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
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { BackLink } from '@/shared/ui/page/BackLink'
import { HeaderBar } from '@/shared/ui/page/HeaderBar'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { openBlob } from '@/shared/lib/native/saveBlob'
import type { ViewedDocument } from '../../lib/types'

export function DocumentToolbar({
  doc,
  page,
  pages,
  zoom,
  treeToggle,
  go,
  zoomBy,
  toggleHighlights,
}: {
  doc: ViewedDocument
  page: number
  pages: number
  zoom: number
  treeToggle?: ReactNode | undefined
  go: (page: number) => void
  zoomBy: (step: 1 | -1) => void
  toggleHighlights: () => void
}) {
  const t = useT()
  const run = useRun()
  const format = useFormat()
  const phone = usePhone()
  const { files } = useDevice()
  const openOriginal = () =>
    void files
      .get(doc.blobId)
      .then((blob) => blob && openBlob(new Blob([blob], { type: 'application/pdf' }), pdfName(doc)))
      .catch((error: unknown) => reportFailure(t, error))
  const toggle = !phone && treeToggle
  return (
    <HeaderBar border className={cn(toggle && 'ps-2')}>
      {toggle}
      <BackLink
        label={t('screen.topic')}
        tone={phone ? 'brand' : 'quiet'}
        className="self-center"
        onBack={() => run('nav.topic.open', { topicId: doc.topicId })}
      />
      {!phone && (
        <span className="flex min-w-0 items-center gap-2 border-s border-line-soft ps-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-red/10 text-red">
            <FileText className="size-3.5" />
          </span>
          <span dir="auto" className="truncate text-body font-medium">
            {doc.title}
          </span>
        </span>
      )}
      {phone && (
        <span className="min-w-0 flex-1 truncate text-center text-body font-medium">
          {t('doc.pageShort', { page })}
        </span>
      )}
      <div className="ms-auto flex items-center gap-1">
        {!phone && (
          <>
            <IconButton
              inkOnHover
              label={t('doc.previousPage')}
              disabled={page <= 1}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft className="rtl:-scale-x-100" />
            </IconButton>
            <PageField page={page} pages={pages} onGo={go} />
            <IconButton
              inkOnHover
              label={t('doc.nextPage')}
              disabled={pages === 0 || page >= pages}
              onClick={() => go(page + 1)}
            >
              <ChevronRight className="rtl:-scale-x-100" />
            </IconButton>
            <span className="mx-1 h-5 border-s border-line-soft" />
            <IconButton inkOnHover label={t('doc.zoomOut')} onClick={() => zoomBy(-1)}>
              <Minus />
            </IconButton>
            <span className="w-11 text-center font-mono text-meta">{format.percent(zoom)}</span>
            <IconButton inkOnHover label={t('doc.zoomIn')} onClick={() => zoomBy(1)}>
              <Plus />
            </IconButton>
          </>
        )}
        <IconButton inkOnHover label={t('doc.search')} onClick={() => run('ui.doc.search.set')}>
          <Search />
        </IconButton>
        {phone ? (
          <IconButton inkOnHover label={t('doc.highlights')} onClick={toggleHighlights}>
            <ListTree />
          </IconButton>
        ) : (
          <>
            <IconButton inkOnHover label={t('doc.openOriginal')} onClick={openOriginal}>
              <ExternalLink />
            </IconButton>
            <IconButton inkOnHover label={t('doc.highlights')} onClick={toggleHighlights}>
              <ListTree />
            </IconButton>
          </>
        )}
      </div>
    </HeaderBar>
  )
}

const pdfName = ({ title }: ViewedDocument) => (/\.pdf$/i.test(title) ? title : `${title}.pdf`)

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
      className="flex items-center gap-1.5 text-ui text-ink-3"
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
        className="h-8 w-11 rounded-md border border-line bg-surface text-center font-mono text-ui outline-none focus:border-brand/60"
        onChange={(event) => setText(event.target.value)}
        onBlur={() => setText(String(page))}
      />
      <span className="font-mono text-ui">/ {pages || '–'}</span>
    </form>
  )
}
