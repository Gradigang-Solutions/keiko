import type { QueryMap, SearchFilter } from '@keiko/commands'
import type { ReactNode } from 'react'
import type { useRunAndClose } from '@/shared/hooks/device/useRun'
import type { useFormat } from '@/shared/hooks/i18n/useFormat'
import type { useT } from '@/shared/hooks/i18n/useT'

export type Results = QueryMap['search.results.get']['result']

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

export const SEARCH_LIST = 'search-options'
