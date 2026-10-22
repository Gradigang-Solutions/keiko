import { useQuery } from '@/shared/hooks/read/useQuery'

const NONE: never[] = []

export type Highlight = ReturnType<typeof useHighlights>['highlights'][number]

export function useHighlights(materialId: string) {
  const highlights = useQuery('doc.highlight.list', { materialId }) ?? NONE
  return {
    highlights,
    made: highlights.filter((h) => h.cardIds.length > 0).length,
    draftable: highlights.some((h) => h.cardIds.length === 0),
  }
}
