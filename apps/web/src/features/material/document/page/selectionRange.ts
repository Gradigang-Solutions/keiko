import type { PageSelection } from '../types'

export interface PageLayout {
  divs: HTMLElement[]
  starts: number[]
  lengths: number[]
  text: string
}

/** The selection inside the text layer as offsets in the page text, or null. */
export function selectionRange(
  layout: PageLayout,
  layer: HTMLElement,
  selection: Selection | null,
): PageSelection | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!layer.contains(range.startContainer) || !layer.contains(range.endContainer)) return null
  const offsetOf = (node: Node, offset: number): number => {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
    const i = element ? layout.divs.indexOf(element as HTMLElement) : -1
    if (i >= 0) {
      const inside = node.nodeType === Node.TEXT_NODE ? offset : offset > 0 ? Infinity : 0
      return layout.starts[i]! + Math.min(inside, layout.lengths[i]!)
    }
    const point = document.createRange()
    point.setStart(node, offset)
    const next = layout.divs.findIndex((div) => point.comparePoint(div, 0) >= 0)
    return next >= 0 ? layout.starts[next]! : layout.text.length
  }
  const start = offsetOf(range.startContainer, range.startOffset)
  const end = offsetOf(range.endContainer, range.endOffset)
  const text = layout.text.slice(start, end).trim()
  return end > start && text ? { start, end, text } : null
}
