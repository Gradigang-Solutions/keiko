import { useEffect, useState, type RefObject } from 'react'
import type { PdfPageHandle } from './page/PdfPage'
import type { PlacedSelection } from './types'

/** The text selected on the page, placed over the surface for its menu. */
export function useSelection(
  pageRef: RefObject<PdfPageHandle | null>,
  surface: RefObject<HTMLDivElement | null>,
) {
  const [selection, setSelection] = useState<PlacedSelection | null>(null)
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
