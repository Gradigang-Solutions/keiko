import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Highlighter,
  ListTree,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  Sparkle,
  X,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQuery, useSettingValue } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { ExplainPanel, Explanation } from '@/features/ai'
import { ResizablePanel } from '@/components/ResizablePanel'
import { TopicTree, useSidePanel } from '@/features/topics'
import { saveView, useView } from '@/lib/views'
import { openPdf, pageText, textItems } from './pdf'
import { PdfPage, type PageMark, type PageSelection, type PdfPageHandle } from './PdfPage'

/** What the viewer shows: a document of a topic. */
export interface ViewedDocument {
  id: string
  topicId: string
  title: string
  blobId: string
}

type Highlight = NonNullable<ReturnType<typeof useHighlights>>[number]

const useHighlights = (materialId: string) => useQuery('doc.highlight.list', { materialId })

/** Reading width of a page at 100% (04b §8: max 600 px). */
const PAGE_WIDTH = 600
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

/** A match of the search, by page and range of its text. */
interface Match {
  page: number
  start: number
  end: number
}

/**
 * The document viewer (04b): one page at a time on a reading surface, its text selectable to
 * highlight it or make a card from it, the highlights listed beside; the topic tree stays. On a
 * phone (M05b), the page fills the screen and the highlights open as a sheet.
 */
export function DocumentViewer({ document: doc }: { document: ViewedDocument }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus, files } = useDevice()
  const panel = useSidePanel()
  const zoom = useView('doc.zoom')
  const highlights = useHighlights(doc.id)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [missing, setMissing] = useState(false)
  const [page, setPage] = useState(1)
  const [selection, setSelection] = useState<(PageSelection & { x: number; y: number }) | null>(
    null,
  )
  const [active, setActive] = useState<string | null>(null)
  // The chat explaining a passage (04b), over the highlights; with AI off, nothing of it shows.
  const [explaining, setExplaining] = useState<string | null>(null)
  const ai = useSettingValue('ai.enabled') === true
  const [listOpen, setListOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const [search, setSearch] = useState<{ text: string; matches: Match[]; at: number } | null>(null)
  const [surfaceWidth, setSurfaceWidth] = useState(0)
  const pageRef = useRef<PdfPageHandle>(null)
  const surface = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const pages = pdf?.numPages ?? 0

  useEffect(() => {
    let live = true
    setPdf(null)
    setMissing(false)
    openPdf(doc.blobId, files.get)
      .then((opened) => live && setPdf(opened))
      .catch(() => live && setMissing(true))
    return () => {
      live = false
    }
  }, [doc.blobId, files])

  // The page stays within the document (a shorter one than the position remembered).
  useEffect(() => {
    if (pages > 0 && page > pages) setPage(pages)
  }, [pages, page])

  // The page fits the surface on a narrow screen.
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
  // The next preset past the zoom shown (any zoom, presets or not); none past the last.
  const zoomBy = (step: 1 | -1) => {
    const next = step > 0 ? ZOOMS.find((z) => z > zoom) : ZOOMS.findLast((z) => z < zoom)
    if (next !== undefined) saveView('doc.zoom', next)
  }
  useUiAction('doc.page.set', (action) => go(action.page ?? page + (action.step ?? 0)))
  useUiAction('doc.zoom.set', (action) =>
    action.zoom !== undefined ? saveView('doc.zoom', action.zoom) : zoomBy(action.step ?? 1),
  )
  useUiAction('doc.search.set', ({ open }) => {
    if (open === false) {
      setSearch(null)
      return
    }
    setSearch((current) => current ?? { text: '', matches: [], at: 0 })
    requestAnimationFrame(() => searchInput.current?.select())
  })
  useUiAction('doc.highlights.set', ({ open }) => {
    if (phone) setListOpen((current) => open ?? !current)
    else setPanelOpen((current) => open ?? !current)
  })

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
    void bus
      .execute('ai.selection.explain', { materialId: doc.id, text: from.text, page, chatId })
      .catch((error: unknown) => reportFailure(t, error))
  }
  const selected = () => pageRef.current?.selection(window.getSelection()) ?? null

  useScreenKeys(
    'documentViewer',
    {
      'doc.highlight.create': () => {
        const current = selected()
        if (current) void highlight(current)
      },
      'ui.doc.search.set': () => void bus.execute('ui.doc.search.set').catch(console.error),
    },
    {
      ArrowLeft: () => void bus.execute('ui.doc.page.set', { step: -1 }).catch(console.error),
      ArrowRight: () => void bus.execute('ui.doc.page.set', { step: 1 }).catch(console.error),
      'Mod+=': () => void bus.execute('ui.doc.zoom.set', { step: 1 }).catch(console.error),
      'Mod+Shift+=': () => void bus.execute('ui.doc.zoom.set', { step: 1 }).catch(console.error),
      'Mod+-': () => void bus.execute('ui.doc.zoom.set', { step: -1 }).catch(console.error),
    },
  )

  // The selection menu shows above a selection made on the page.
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

  // Search: every page's text, read once a search opens (typing doesn't start it over).
  const [texts, setTexts] = useState<string[] | null>(null)
  const searching = search !== null
  useEffect(() => {
    if (!searching || texts || !pdf) return
    let live = true
    void (async () => {
      const all: string[] = []
      for (let n = 1; n <= pdf.numPages; n++) {
        const content = await (await pdf.getPage(n)).getTextContent()
        all.push(pageText(textItems(content)))
      }
      if (live) setTexts(all)
    })()
    return () => {
      live = false
    }
  }, [searching, texts, pdf])
  const runSearch = (text: string) => {
    const needle = text.trim().toLowerCase()
    const matches: Match[] = []
    if (needle && texts) {
      texts.forEach((onPage, i) => {
        const haystack = onPage.toLowerCase()
        for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1))
          matches.push({ page: i + 1, start: at, end: at + needle.length })
      })
    }
    const at = Math.max(
      0,
      matches.findIndex((match) => match.page >= page),
    )
    setSearch({ text, matches, at })
    if (matches[at]) go(matches[at].page)
  }
  // What was typed before the texts arrived is searched once they do.
  const typed = search?.text
  useEffect(() => {
    if (texts && typed) runSearch(typed)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when the texts arrive
  }, [texts])
  const stepMatch = (step: 1 | -1) => {
    if (!search || search.matches.length === 0) return
    const at = (search.at + step + search.matches.length) % search.matches.length
    setSearch({ ...search, at })
    go(search.matches[at]!.page)
  }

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

  const toggleHighlights = () => void bus.execute('ui.doc.highlights.set').catch(console.error)
  const madeCards = (highlights ?? []).filter((h) => h.cardIds.length > 0).length
  // Highlights without a card yet, which Draft cards from highlights takes (while AI is on).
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
      {panel.open && !phone && (
        <ResizablePanel width={panel.width} label={t('topic.resizeTree')} className="max-lg:hidden">
          <aside className="h-full overflow-y-auto border-e border-line-soft bg-pane/60 p-3">
            <TopicTree currentId={doc.topicId} />
          </aside>
        </ResizablePanel>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-3 sm:px-4">
          <button
            type="button"
            className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] text-ink-3 hover:bg-pane max-sm:text-brand-text"
            onClick={() =>
              void bus.execute('nav.topic.open', { topicId: doc.topicId }).catch(console.error)
            }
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
                  onClick={() =>
                    void bus.execute('ui.doc.page.set', { step: -1 }).catch(console.error)
                  }
                >
                  <ChevronLeft className="rtl:-scale-x-100" />
                </IconButton>
                <PageField page={page} pages={pages} onGo={go} />
                <IconButton
                  label={t('doc.nextPage')}
                  disabled={pages === 0 || page >= pages}
                  onClick={() =>
                    void bus.execute('ui.doc.page.set', { step: 1 }).catch(console.error)
                  }
                >
                  <ChevronRight className="rtl:-scale-x-100" />
                </IconButton>
                <span className="mx-1 h-5 border-s border-line-soft" />
                <IconButton label={t('doc.zoomOut')} onClick={() => zoomBy(-1)}>
                  <Minus />
                </IconButton>
                <span className="w-11 text-center font-mono text-[12px]">
                  {format.percent(zoom)}
                </span>
                <IconButton label={t('doc.zoomIn')} onClick={() => zoomBy(1)}>
                  <Plus />
                </IconButton>
              </>
            )}
            <IconButton
              label={t('doc.search')}
              onClick={() => void bus.execute('ui.doc.search.set').catch(console.error)}
            >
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
        {search && (
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-4">
            <Search className="size-4 text-ink-4" />
            <input
              ref={searchInput}
              dir="auto"
              autoFocus
              value={search.text}
              placeholder={t('doc.searchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-4"
              onChange={(event) => runSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  stepMatch(event.shiftKey ? -1 : 1)
                } else if (event.key === 'Escape') {
                  void bus.execute('ui.doc.search.set', { open: false }).catch(console.error)
                }
              }}
            />
            <span className="font-mono text-[12px] text-ink-4">
              {search.text.trim()
                ? texts
                  ? t('doc.matches', {
                      at: search.matches.length ? search.at + 1 : 0,
                      count: search.matches.length,
                    })
                  : '…'
                : ''}
            </span>
            <IconButton label={t('doc.previousMatch')} onClick={() => stepMatch(-1)}>
              <ChevronLeft className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t('doc.nextMatch')} onClick={() => stepMatch(1)}>
              <ChevronRight className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton
              label={t('doc.closeSearch')}
              onClick={() =>
                void bus.execute('ui.doc.search.set', { open: false }).catch(console.error)
              }
            >
              <X />
            </IconButton>
          </div>
        )}
        <div className="relative flex min-h-0 flex-1">
          <div
            ref={surface}
            className="relative min-w-0 flex-1 overflow-auto bg-[color-mix(in_srgb,var(--ink-1)_6%,var(--paper))] px-2 py-4 sm:px-6 sm:py-6"
          >
            {missing ? (
              <p className="mx-auto max-w-[420px] pt-16 text-center text-[14px] text-ink-3">
                {t('doc.unavailable')}
              </p>
            ) : pdf ? (
              <div className="mx-auto w-fit" dir="ltr">
                <PdfPage ref={pageRef} pdf={pdf} page={page} width={width} marks={marks} />
              </div>
            ) : (
              <p className="pt-16 text-center text-[13px] text-ink-4">{t('doc.loading')}</p>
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
              <div className="flex items-baseline gap-2 border-b border-line-soft px-4 py-3">
                <h2 className="text-[14px] font-semibold">{t('doc.highlights')}</h2>
                <span className="text-[12px] text-ink-4">{highlights?.length ?? 0}</span>
                <span className="ms-auto text-[12px] text-ink-4">
                  {t('doc.madeIntoCards', { count: madeCards })}
                </span>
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
          <div className="flex h-11 shrink-0 items-center gap-3 border-t border-line-soft px-4 text-[13px] text-ink-3">
            <button type="button" aria-label={t('doc.previousPage')} onClick={() => go(page - 1)}>
              <ChevronLeft className="size-4 rtl:-scale-x-100" />
            </button>
            <span className="font-mono">
              {page} / {pages || '–'}
            </span>
            <button type="button" aria-label={t('doc.nextPage')} onClick={() => go(page + 1)}>
              <ChevronRight className="size-4 rtl:-scale-x-100" />
            </button>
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
        <Dialog open={listOpen} onOpenChange={setListOpen}>
          <DialogContent className="top-auto bottom-0 max-h-[80dvh] translate-y-0 overflow-y-auto rounded-b-none p-0">
            <DialogHeader className="px-4 pt-4">
              <DialogTitle>{t('doc.highlights')}</DialogTitle>
              <DialogDescription>{t('doc.madeIntoCards', { count: madeCards })}</DialogDescription>
            </DialogHeader>
            {list}
            {draftable && <DraftCards materialId={doc.id} />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

/**
 * ✦ Draft cards from highlights (04b): cards for the highlights without one, a proposal that
 * waits in Pending changes; a toast says when it's there.
 */
function DraftCards({ materialId }: { materialId: string }) {
  const t = useT()
  const { bus } = useDevice()
  const [busy, setBusy] = useState(false)
  const draft = () => {
    setBusy(true)
    const note = toast.loading(t('doc.drafting'))
    bus
      .execute('ai.card.draftFromHighlights', { materialId })
      .then((result) =>
        result.proposalId
          ? toast.success(t('doc.draftedCards'), {
              id: note,
              action: {
                label: t('doc.reviewDrafted'),
                onClick: () => void bus.execute('ui.pendingChanges.open').catch(console.error),
              },
            })
          : toast(t('doc.draftedNone'), { id: note }),
      )
      .catch((error: unknown) => {
        toast.dismiss(note)
        reportFailure(t, error)
      })
      .finally(() => setBusy(false))
  }
  return (
    <div className="border-t border-line-soft px-4 py-3">
      <Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={draft}>
        <Sparkle className="text-brand-text" />
        <span className={cn(busy && 'ai-shimmer')}>{t('doc.draftCards')}</span>
      </Button>
    </div>
  )
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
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

/** "16 / 29": the page, typed to go to one. */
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

/** Over a selection: Highlight, Make card, and ✦ Explain while AI is on. */
function SelectionMenu({
  x,
  y,
  phone,
  onHighlight,
  onMakeCard,
  onExplain,
}: {
  x: number
  y: number
  phone: boolean
  onHighlight: () => void
  onMakeCard: () => void
  onExplain?: () => void
}) {
  const t = useT()
  return (
    <div
      role="toolbar"
      aria-label={t('doc.selection')}
      className={cn(
        'absolute z-10 flex -translate-x-1/2 -translate-y-full gap-0.5 rounded-lg p-1 shadow-lg',
        phone ? 'bg-ink-1 text-paper' : 'border border-line bg-surface',
      )}
      style={{ left: x, top: y - 8 }}
      // The selection stays while a button is pressed.
      onPointerDown={(event) => event.preventDefault()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onHighlight}
      >
        <span className="size-2.5 rounded-[3px] bg-[rgb(250_210_80)]" />
        {t('doc.highlight')}
        {!phone && <Kbd>H</Kbd>}
      </button>
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onMakeCard}
      >
        <Plus className="size-3.5" />
        {t('doc.makeCard')}
      </button>
      {onExplain && (
        <button
          type="button"
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
            phone ? 'hover:bg-white/10' : 'hover:bg-pane',
          )}
          onClick={onExplain}
        >
          <Sparkle className={cn('size-3.5', !phone && 'text-brand-text')} />
          {t('doc.explain')}
        </button>
      )}
    </div>
  )
}

/** The highlights, by page: their text, note and whether a card was made from them. */
function HighlightList({
  highlights,
  active,
  onShow,
  onMakeCard,
}: {
  highlights: readonly Highlight[]
  active: string | null
  onShow: (highlight: Highlight) => void
  onMakeCard: (highlight: Highlight) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [editing, setEditing] = useState<{ id: string; note: string } | null>(null)
  if (highlights.length === 0) {
    return (
      <p className="flex items-start gap-2 px-4 py-6 text-[13px] text-ink-4">
        <Highlighter className="mt-0.5 size-4 shrink-0" />
        {t('doc.noHighlights')}
      </p>
    )
  }
  return (
    <ul>
      {highlights.map((h) => (
        <li
          key={h.id}
          className={cn('border-b border-line-soft px-4 py-3', h.id === active && 'bg-pane/70')}
        >
          <div className="flex items-start gap-2">
            <button
              type="button"
              dir="auto"
              className="min-w-0 flex-1 border-s-[3px] border-[rgb(250_210_80)] ps-3 text-start font-serif text-[15px] leading-[1.45] text-ink-1"
              onClick={() => onShow(h)}
            >
              {h.text}
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t('doc.highlightActions')}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-4 hover:bg-pane"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing({ id: h.id, note: h.note ?? '' })}>
                  {h.note ? t('doc.editNote') : t('doc.addNote')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onMakeCard(h)}>
                  {t('doc.makeCard')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-red"
                  onSelect={() =>
                    void bus
                      .execute('doc.highlight.delete', { highlightId: h.id })
                      .catch((error: unknown) => reportFailure(t, error))
                  }
                >
                  {t('doc.removeHighlight')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {editing?.id === h.id ? (
            <form
              className="mt-2 flex flex-col gap-2 ps-[15px]"
              onSubmit={(event) => {
                event.preventDefault()
                bus
                  .execute('doc.highlight.update', { highlightId: h.id, note: editing.note })
                  .then(() => setEditing(null))
                  .catch((error: unknown) => reportFailure(t, error))
              }}
            >
              <textarea
                dir="auto"
                autoFocus
                rows={2}
                value={editing.note}
                className="rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] outline-none focus:border-brand/60"
                onChange={(event) => setEditing({ id: h.id, note: event.target.value })}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  {t('dialog.cancel')}
                </Button>
                <Button type="submit" size="sm">
                  {t('editor.save')}
                </Button>
              </div>
            </form>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 ps-[15px] text-[12px] text-ink-4">
              <span>{t('doc.pageShort', { page: h.page })}</span>
              {h.note && (
                <span dir="auto" className="text-ink-3">
                  · {h.note}
                </span>
              )}
              {h.cardIds.length > 0 && (
                <span className="flex items-center gap-1 text-green">
                  <Check className="size-3" />
                  {t('doc.cardMade')}
                </span>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
