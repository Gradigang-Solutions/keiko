import { searchStatus, topLevelTerms, type CardStatus, type TopLevelTerm } from '@keiko/core'

export type Filter = TopLevelTerm &
  (
    | { field: 'tag' | 'deck' | 'note' | 'cid' | 'proposal'; status?: undefined }
    | { field: 'is'; status: CardStatus }
  )

export function filtersOf(query: string): Filter[] {
  return topLevelTerms(query).flatMap((term): Filter[] => {
    const { key } = term
    if (key === 'tag' || key === 'deck' || key === 'note' || key === 'cid' || key === 'proposal') {
      return [{ ...term, field: key }]
    }
    // A status still being typed (`is:su`) isn't a filter yet.
    const status = key === 'is' ? searchStatus(term.value) : null
    return status ? [{ ...term, field: 'is', status }] : []
  })
}
