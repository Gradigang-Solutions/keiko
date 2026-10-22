import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAiEnabled } from '@/shared/hooks/ai/useAiEnabled'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useRun } from '@/shared/lib/device/errors'
import { usePhone } from '@/shared/hooks/usePhone'
import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import { ExplainPanel, Explanation } from '@/features/ai'
import { Highlights } from '../highlights/Highlights'
import { useHighlightActions } from '../../hooks/useHighlightActions'
import { useHighlights } from '../../hooks/useHighlights'
import { DocumentSearchBar } from './DocumentSearchBar'
import { DocumentSurface } from './DocumentSurface'
import { DocumentToolbar } from './DocumentToolbar'
import { pageMarks } from '../../lib/pageMarks'
import { openPdf } from '@/features/material'
import type { PdfPageHandle } from './PdfPage'
import { PhonePager } from './PhonePager'
import type { ViewedDocument } from '../../lib/types'
import { useDocumentSearch } from '../../hooks/document/useDocumentSearch'
import { usePageView } from '../../hooks/document/usePageView'
import { useSelection } from '../../hooks/document/useSelection'

export function DocumentViewer({
  document: doc,
  tree,
  treeToggle,
}: {
  document: ViewedDocument
  tree?: ReactNode
  treeToggle?: ReactNode
}) {
  const run = useRun()
  const phone = usePhone()
  const ai = useAiEnabled()
  const { highlights } = useHighlights(doc.id)
  const { pdf, missing } = useOpenedPdf(doc.blobId)
  const [active, setActive] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const pageRef = useRef<PdfPageHandle>(null)
  const surface = useRef<HTMLDivElement>(null)
  const { selection, setSelection, selected } = useSelection(pageRef, surface)
  const clearSelection = () => setSelection(null)
  const { page, zoom, width, go, zoomBy } = usePageView(pdf?.numPages ?? 0, surface, clearSelection)
  const actions = useHighlightActions(doc.id, page, clearSelection)

  useScreenKeys(
    'documentViewer',
    {
      'doc.highlight.create': () => {
        const current = selected()
        if (current) void actions.highlight(current)
      },
      'ui.doc.search.set': () => run('ui.doc.search.set'),
    },
    {
      ArrowLeft: () => go(page - 1),
      ArrowRight: () => go(page + 1),
      'Mod+=': () => zoomBy(1),
      'Mod+Shift+=': () => zoomBy(1),
      'Mod+-': () => zoomBy(-1),
    },
  )

  const finding = useDocumentSearch(pdf, page, go)
  const { search } = finding
  const marks = useMemo(
    () => pageMarks(highlights, page, active, search?.matches[search.at]),
    [highlights, page, active, search],
  )

  return (
    <div className="flex min-h-0 flex-1">
      {!phone && tree}
      <div className="flex min-w-0 flex-1 flex-col">
        <DocumentToolbar
          doc={doc}
          page={page}
          pages={pdf?.numPages ?? 0}
          zoom={zoom}
          treeToggle={treeToggle}
          go={go}
          zoomBy={zoomBy}
          toggleHighlights={() => (phone ? setListOpen((on) => !on) : setPanelOpen((on) => !on))}
        />
        {search && <DocumentSearchBar {...finding} search={search} />}
        <div className="relative flex min-h-0 flex-1">
          <DocumentSurface
            surface={surface}
            pageRef={pageRef}
            pdf={pdf}
            missing={missing}
            page={page}
            width={width}
            marks={marks}
            selection={selection}
            actions={actions}
          />
          <Highlights
            materialId={doc.id}
            open={phone ? listOpen : panelOpen}
            onOpenChange={phone ? setListOpen : setPanelOpen}
            active={active}
            onShow={(h) => {
              setActive(h.id)
              go(h.page)
              setListOpen(false)
            }}
            onMakeCard={(h) => void actions.makeCard(h.text, h.id)}
          />
          {actions.explaining && ai && (
            <ExplainPanel phone={phone} onClose={actions.stopExplaining}>
              <Explanation key={actions.explaining} chatId={actions.explaining} />
            </ExplainPanel>
          )}
        </div>
        {phone && <PhonePager materialId={doc.id} page={page} pages={pdf?.numPages ?? 0} go={go} />}
      </div>
    </div>
  )
}

function useOpenedPdf(blobId: string) {
  const { files } = useDevice()
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    setPdf(null)
    setMissing(false)
    openPdf(blobId, files.get)
      .then((opened) => live && setPdf(opened))
      .catch(() => live && setMissing(true))
    return () => {
      live = false
    }
  }, [blobId, files])
  return { pdf, missing }
}
