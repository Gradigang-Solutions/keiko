import { TextLayer, type PDFDocumentProxy } from 'pdfjs-dist'
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { pageText, textItems } from './pdf'

/** A range of a page's text drawn over it: a highlight, or a search match. */
export interface PageMark {
  key: string
  start: number
  end: number
  kind: 'highlight' | 'match'
  active?: boolean
}

/** What a selection on the page is: its range of the page's text, and that text. */
export interface PageSelection {
  start: number
  end: number
  text: string
}

export interface PdfPageHandle {
  /** The selection, when it lies within this page's text; null otherwise. */
  selection(selection: Selection | null): PageSelection | null
}

/** The page's text runs as laid out: each run's element, and where its text starts. */
interface Layout {
  divs: HTMLElement[]
  starts: number[]
  lengths: number[]
  text: string
}

/**
 * One page of a PDF at `width` pixels: drawn on a canvas, with pdf.js's text layer over it for
 * selecting, and `marks` (highlights, search matches) drawn under the text.
 */
export const PdfPage = forwardRef<
  PdfPageHandle,
  { pdf: PDFDocumentProxy; page: number; width: number; marks: readonly PageMark[] }
>(function PdfPage({ pdf, page, width, marks }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const textLayer = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number; scale: number }>()
  const [layout, setLayout] = useState<Layout | null>(null)
  const [rects, setRects] = useState<{ key: string; mark: PageMark; rect: DOMRect }[]>([])

  useEffect(() => {
    let live = true
    let cancel = () => {}
    setLayout(null)
    void (async () => {
      const proxy = await pdf.getPage(page)
      if (!live) return
      const scale = width / proxy.getViewport({ scale: 1 }).width
      const viewport = proxy.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height, scale })
      const surface = canvas.current
      const layer = textLayer.current
      if (!surface || !layer) return
      const ratio = window.devicePixelRatio || 1
      surface.width = Math.floor(viewport.width * ratio)
      surface.height = Math.floor(viewport.height * ratio)
      surface.style.width = `${viewport.width}px`
      surface.style.height = `${viewport.height}px`
      const render = proxy.render({
        canvas: surface,
        canvasContext: surface.getContext('2d')!,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      })
      // Cancellable from now: the next page or width draws on the same canvas, which pdf.js
      // refuses while this render runs.
      cancel = () => render.cancel()
      // A render cancelled before it's awaited below rejects unawaited: that's expected.
      render.promise.catch(() => {})
      const content = await proxy.getTextContent()
      if (!live) return
      layer.replaceChildren()
      const text = new TextLayer({ textContentSource: content, container: layer, viewport })
      cancel = () => {
        render.cancel()
        text.cancel()
      }
      await Promise.all([render.promise, text.render()])
      if (!live) return
      // The text layer's runs are the content's text items, in order (`pageText`).
      const items = textItems(content)
      const starts: number[] = []
      const lengths: number[] = []
      let at = 0
      for (const item of items) {
        starts.push(at)
        lengths.push(item.str.length)
        at += item.str.length + (item.hasEOL ? 1 : 0)
      }
      setLayout({ divs: text.textDivs, starts, lengths, text: pageText(items) })
    })().catch((error: unknown) => {
      // A render cancelled by the next one isn't a failure.
      if ((error as { name?: string }).name !== 'RenderingCancelledException') console.error(error)
    })
    return () => {
      live = false
      cancel()
    }
  }, [pdf, page, width])

  // The marks' boxes, from the runs' text where each mark falls, relative to the page.
  useLayoutEffect(() => {
    if (!layout || !box.current) {
      setRects([])
      return
    }
    const origin = box.current.getBoundingClientRect()
    const found: { key: string; mark: PageMark; rect: DOMRect }[] = []
    const range = document.createRange()
    for (const mark of marks) {
      layout.divs.forEach((div, i) => {
        const start = layout.starts[i]!
        const end = start + layout.lengths[i]!
        const from = Math.max(mark.start, start) - start
        const to = Math.min(mark.end, end) - start
        const node = div.firstChild
        if (to <= from || !node || node.nodeType !== Node.TEXT_NODE) return
        range.setStart(node, from)
        range.setEnd(node, to)
        for (const rect of range.getClientRects()) {
          found.push({
            key: `${mark.key}:${i}:${found.length}`,
            mark,
            rect: new DOMRect(rect.x - origin.x, rect.y - origin.y, rect.width, rect.height),
          })
        }
      })
    }
    setRects(found)
  }, [layout, marks])

  useImperativeHandle(
    ref,
    () => ({
      selection(selection) {
        const layer = textLayer.current
        if (!layout || !layer || !selection || selection.isCollapsed || selection.rangeCount === 0)
          return null
        const range = selection.getRangeAt(0)
        if (!layer.contains(range.startContainer) || !layer.contains(range.endContainer))
          return null
        const offsetOf = (node: Node, offset: number): number => {
          const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
          const i = element ? layout.divs.indexOf(element as HTMLElement) : -1
          if (i >= 0) {
            const inside = node.nodeType === Node.TEXT_NODE ? offset : offset > 0 ? Infinity : 0
            return layout.starts[i]! + Math.min(inside, layout.lengths[i]!)
          }
          // Between runs: where the next run starts.
          const point = document.createRange()
          point.setStart(node, offset)
          const next = layout.divs.findIndex((div) => point.comparePoint(div, 0) >= 0)
          return next >= 0 ? layout.starts[next]! : layout.text.length
        }
        const start = offsetOf(range.startContainer, range.startOffset)
        const end = offsetOf(range.endContainer, range.endOffset)
        const text = layout.text.slice(start, end).trim()
        return end > start && text ? { start, end, text } : null
      },
    }),
    [layout],
  )

  return (
    <div
      ref={box}
      className="pdf-page shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.06)]"
      style={
        {
          width: size?.width ?? width,
          height: size?.height ?? width * 1.3,
          '--total-scale-factor': size?.scale ?? 1,
        } as React.CSSProperties
      }
    >
      <canvas ref={canvas} />
      {rects.map(({ key, mark, rect }) => (
        <span
          key={key}
          className="pdf-mark"
          data-active={mark.active ? '' : undefined}
          data-match={mark.kind === 'match' ? '' : undefined}
          style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
        />
      ))}
      <div ref={textLayer} className="textLayer" />
    </div>
  )
})
