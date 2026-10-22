import { useQuery } from '@/lib/read/useQuery'

const NONE: never[] = []

export type Highlight = ReturnType<typeof useHighlights>['highlights'][number]

/** The document's highlights, how many became cards, and whether any are left to draft from. */
export function useHighlights(materialId: string) {
  const highlights = useQuery('doc.highlight.list', { materialId }) ?? NONE
  return {
    highlights,
    made: highlights.filter((h) => h.cardIds.length > 0).length,
    draftable: highlights.some((h) => h.cardIds.length === 0),
  }
}
