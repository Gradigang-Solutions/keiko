import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '@/components/buttons/IconButton'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { PanelTitle } from '@/components/panel/PanelTitle'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useSettingValue } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { ExplainPanel, Explanation } from '@/features/ai'
import { TopicTreePanel, useSidePanel } from '@/features/topics'
import { saveView, useView } from '@/lib/views'
import { SearchBar, useDocumentSearch } from './DocumentSearch'
import { DocumentToolbar } from './DocumentToolbar'
import { DraftCards, HighlightList, SelectionMenu, useHighlights } from './Highlights'
import { openPdf } from './pdf'
import { PdfPage, type PageMark, type PageSelection, type PdfPageHandle } from './PdfPage'

export interface ViewedDocument {
  id: string
  topicId: string
  title: string
  blobId: string
}

const PAGE_WIDTH = 600
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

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

/** The text selected on the page, placed over the surface for its menu. */
function useSelection(
  pageRef: RefObject<PdfPageHandle | null>,
  surface: RefObject<HTMLDivElement | null>,
) {
  const [selection, setSelection] = useState<(PageSelection & { x: number; y: number }) | null>(
    null,
  )
  const selected = () => pageRef.current?.selection(window.getSelection()) ?? null
  useEffect(() => {
    const onUp = () =>
      requestAnimationFrame(() => {
        const current = selected()
        const box = surface.current?.getBoundingClientRect()
        const range = window.getSelection()?.rangeCount
          ? window.getSelection()!.getRangeAt(0)
          : null
        if (!current || !box || !range) {
          setSelection(null)
          return
        }
        const rect = range.getBoundingClientRect()
        setSelection({
          ...current,
          x: rect.left + rect.width / 2 - box.left + (surface.current?.scrollLeft ?? 0),
          y: rect.top - box.top + (surface.current?.scrollTop ?? 0),
        })
      })
    document.addEventListener('pointerup', onUp)
    document.addEventListener('keyup', onUp)
    return () => {
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('keyup', onUp)
    }
  })
  return { selection, setSelection, selected }
}

export function DocumentViewer({ document: doc }: { document: ViewedDocument }) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const { bus, files } = useDevice()
  const panel = useSidePanel()
  const zoom = useView('doc.zoom')
  const highlights = useHighlights(doc.id)
  const { pdf, missing } = useOpenedPdf(doc.blobId)
  const [page, setPage] = useState(1)
  const [active, setActive] = useState<string | null>(null)
  const [explaining, setExplaining] = useState<string | null>(null)
  const ai = useSettingValue('ai.enabled') === true
  const [listOpen, setListOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const [surfaceWidth, setSurfaceWidth] = useState(0)
  const pageRef = useRef<PdfPageHandle>(null)
  const surface = useRef<HTMLDivElement>(null)
  const { selection, setSelection, selected } = useSelection(pageRef, surface)
  const pages = pdf?.numPages ?? 0

  useEffect(() => {
    if (pages > 0 && page > pages) setPage(pages)
  }, [pages, page])

  useEffect(() => {
    const element = surface.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setSurfaceWidth(entry!.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const width = Math.max(200, Math.min(PAGE_WIDTH, surfaceWidth - (phone ? 16 : 48)) * zoom)

  const go = (to: number) => {
    if (pages === 0) return
    setPage(Math.min(pages, Math.max(1, to)))
    setSelection(null)
  }
  const zoomBy = (step: 1 | -1) => {
    const next = step > 0 ? ZOOMS.find((z) => z > zoom) : ZOOMS.findLast((z) => z < zoom)
    if (next !== undefined) saveView('doc.zoom', next)
  }
  const highlight = async (from: PageSelection): Promise<string | null> => {
    try {
      const { highlightId } = await bus.execute('doc.highlight.create', {
        materialId: doc.id,
        page,
        range: { start: from.start, end: from.end },
        text: from.text,
      })
      window.getSelection()?.removeAllRanges()
      setSelection(null)
      return highlightId
    } catch (error) {
      reportFailure(t, error)
      return null
    }
  }
  const makeCard = async (text: string, highlightId?: string) => {
    await bus
      .execute('doc.card.create', {
        materialId: doc.id,
        text,
        ...(highlightId ? { highlightId } : {}),
      })
      .catch((error: unknown) => reportFailure(t, error))
  }
  const explain = (from: PageSelection) => {
    const chatId = crypto.randomUUID()
    setExplaining(chatId)
    window.getSelection()?.removeAllRanges()
    setSelection(null)
    run('ai.selection.explain', { materialId: doc.id, text: from.text, page, chatId })
  }

  useScreenKeys(
    'documentViewer',
    {
      'doc.highlight.create': () => {
        const current = selected()
        if (current) void highlight(current)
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

  const marks = useMemo<PageMark[]>(() => {
    const own = (highlights ?? [])
      .filter((h) => h.page === page)
      .map((h) => ({
        key: h.id,
        start: h.range.start,
        end: h.range.end,
        kind: 'highlight' as const,
        active: h.id === active,
      }))
    const match = search?.matches[search.at]
    return match && match.page === page
      ? [...own, { key: 'match', start: match.start, end: match.end, kind: 'match' as const }]
      : own
  }, [highlights, page, active, search])

  const toggleHighlights = () =>
    phone ? setListOpen((current) => !current) : setPanelOpen((current) => !current)
  const madeCards = (highlights ?? []).filter((h) => h.cardIds.length > 0).length
  const draftable = ai && (highlights ?? []).some((h) => h.cardIds.length === 0)
  const openOriginal = () =>
    void files.get(doc.blobId).then((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    })

  const list = (
    <HighlightList
      highlights={highlights ?? []}
      active={active}
      onShow={(h) => {
        setActive(h.id)
        go(h.page)
        setListOpen(false)
      }}
      onMakeCard={(h) => void makeCard(h.text, h.id)}
    />
  )

  return (
    <div className="flex min-h-0 flex-1">
      {!phone && <TopicTreePanel currentId={doc.topicId} panel={panel} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <DocumentToolbar
          doc={doc}
          page={page}
          pages={pages}
          zoom={zoom}
          panel={panel}
          go={go}
          zoomBy={zoomBy}
          toggleHighlights={toggleHighlights}
          openOriginal={openOriginal}
        />
        {search && <SearchBar {...finding} search={search} />}
        <div className="relative flex min-h-0 flex-1">
          <div
            ref={surface}
            className="relative min-w-0 flex-1 overflow-auto bg-[color-mix(in_srgb,var(--ink-1)_6%,var(--paper))] px-2 py-4 sm:px-6 sm:py-6"
          >
            {missing ? (
              <EmptyNote space="roomy" className="mx-auto max-w-[420px]">
                {t('doc.unavailable')}
              </EmptyNote>
            ) : pdf ? (
              <div className="mx-auto w-fit" dir="ltr">
                <PdfPage ref={pageRef} pdf={pdf} page={page} width={width} marks={marks} />
              </div>
            ) : (
              <EmptyNote space="roomy">{t('doc.loading')}</EmptyNote>
            )}
            {selection && (
              <SelectionMenu
                x={selection.x}
                y={selection.y}
                phone={phone}
                onHighlight={() => void highlight(selection)}
                onMakeCard={() =>
                  void highlight(selection).then(async (id) => {
                    if (id) await makeCard(selection.text, id)
                  })
                }
                {...(ai ? { onExplain: () => explain(selection) } : {})}
              />
            )}
          </div>
          {!phone && panelOpen && (
            <aside className="flex w-[300px] shrink-0 flex-col border-s border-line-soft bg-surface max-md:hidden">
              <div className="border-b border-line-soft px-4 py-3">
                <PanelTitle
                  size="body"
                  title={t('doc.highlights')}
                  count={highlights?.length ?? 0}
                  detail={t('doc.madeIntoCards', { count: madeCards })}
                />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
              {draftable && <DraftCards materialId={doc.id} />}
            </aside>
          )}
          {explaining && ai && (
            <ExplainPanel phone={phone} onClose={() => setExplaining(null)}>
              <Explanation key={explaining} chatId={explaining} />
            </ExplainPanel>
          )}
        </div>
        {phone && (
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
              {t('doc.highlightSummary', {
                highlights: highlights?.length ?? 0,
                cards: madeCards,
              })}
            </span>
          </div>
        )}
      </div>
      {phone && (
        <Drawer open={listOpen} onOpenChange={setListOpen}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>{t('doc.highlights')}</DrawerTitle>
              <DrawerDescription>{t('doc.madeIntoCards', { count: madeCards })}</DrawerDescription>
            </DrawerHeader>
            <div className="min-h-0 overflow-y-auto">
              {list}
              {draftable && <DraftCards materialId={doc.id} />}
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </div>
  )
}
