import { useEffect, useState, type RefObject } from 'react'
import { usePhone } from '@/lib/screen/usePhone'
import { saveView, useView } from '@/lib/screen/views'

const PAGE_WIDTH = 600
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

/** The page shown, the zoom, and the page's width in the surface. */
export function usePageView(
  pages: number,
  surface: RefObject<HTMLDivElement | null>,
  onTurn: () => void,
) {
  const phone = usePhone()
  const zoom = useView('doc.zoom')
  const [page, setPage] = useState(1)
  const [surfaceWidth, setSurfaceWidth] = useState(0)

  useEffect(() => {
    if (pages > 0 && page > pages) setPage(pages)
  }, [pages, page])

  useEffect(() => {
    const element = surface.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setSurfaceWidth(entry!.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [surface])
  const width = Math.max(200, Math.min(PAGE_WIDTH, surfaceWidth - (phone ? 16 : 48)) * zoom)

  const go = (to: number) => {
    if (pages === 0) return
    setPage(Math.min(pages, Math.max(1, to)))
    onTurn()
  }
  const zoomBy = (step: 1 | -1) => {
    const next = step > 0 ? ZOOMS.find((z) => z > zoom) : ZOOMS.findLast((z) => z < zoom)
    if (next !== undefined) saveView('doc.zoom', next)
  }
  return { page, zoom, width, go, zoomBy }
}
