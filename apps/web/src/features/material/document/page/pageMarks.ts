import type { PageMark } from '../types'

interface MarkedHighlight {
  id: string
  page: number
  range: { start: number; end: number }
}

/** The page's highlights, and the current search match when it's on this page. */
export function pageMarks(
  highlights: readonly MarkedHighlight[],
  page: number,
  active: string | null,
  match: { page: number; start: number; end: number } | undefined,
): PageMark[] {
  const own = highlights
    .filter((h) => h.page === page)
    .map((h) => ({
      key: h.id,
      start: h.range.start,
      end: h.range.end,
      kind: 'highlight' as const,
      active: h.id === active,
    }))
  return match && match.page === page
    ? [...own, { key: 'match', start: match.start, end: match.end, kind: 'match' as const }]
    : own
}
