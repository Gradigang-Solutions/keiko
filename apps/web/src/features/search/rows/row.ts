import type { QueryMap, SearchFilter } from '@keiko/commands'
import type { ReactNode } from 'react'
import type { useRunAndClose } from '@/lib/device/errors'
import type { useFormat } from '@/lib/i18n/useFormat'
import type { useT } from '@/lib/i18n/useT'

export type Results = QueryMap['search.results.get']['result']

/** The results a list shows, with the filter and words they were asked for. */
export interface Found {
  results: Results
  filter: SearchFilter
  needle: string
}

export interface Row {
  key: string
  group: keyof typeof groupTitles
  icon: ReactNode
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
  mono?: boolean
  open: () => void
}

/** What the row builders need: strings, formats, and a run that closes the dialog. */
export interface RowContext {
  t: ReturnType<typeof useT>
  format: ReturnType<typeof useFormat>
  go: ReturnType<typeof useRunAndClose>
}

export const groupTitles = {
  recent: 'search.recent',
  topics: 'search.topics',
  material: 'search.material',
  cards: 'search.cards',
  decks: 'search.decks',
  actions: 'search.actions',
} as const
