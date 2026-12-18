import type { UiAction } from './actions.ts'

export type Route =
  | { screen: 'home' }
  | { screen: 'decks' }
  | { screen: 'deck'; deckId: string }
  | { screen: 'topics'; deckId?: string }
  | { screen: 'topic'; topicId: string }
  | { screen: 'material'; materialId: string }
  | { screen: 'browse'; query?: string }
  | { screen: 'stats' }
  | { screen: 'settings'; section?: SettingsSection }
  | { screen: 'noteType'; noteTypeId: string }
  | { screen: 'more' }
  | { screen: 'ai'; chatId?: string }
  | { screen: 'admin'; tab?: AdminTab; userId?: string }

export interface UiService {
  navigate(route: Route): void
  canGoBack(): boolean
  back(): void
  act(action: UiAction): void
}

export const settingsSections = [
  'general',
  'review',
  'ai',
  'aiLog',
  'appearance',
  'noteTypes',
  'shortcuts',
  'sync',
  'connectedApps',
  'data',
] as const
export type SettingsSection = (typeof settingsSections)[number]

export const adminTabs = ['overview', 'accounts', 'registration', 'server'] as const
export type AdminTab = (typeof adminTabs)[number]

export const searchFilters = ['all', 'cards', 'topics', 'decks'] as const
export type SearchFilter = (typeof searchFilters)[number]

export const statsRanges = ['1m', '3m', 'ytd', '1y', 'all'] as const
export type StatsRange = (typeof statsRanges)[number]

export function statsRangeDays(range: StatsRange, today: string): number | null {
  if (range === 'all') return null
  if (range !== 'ytd') return { '1m': 30, '3m': 90, '1y': 365 }[range]
  const start = Date.parse(`${today.slice(0, 4)}-01-01T00:00:00Z`)
  return Math.round((Date.parse(`${today}T00:00:00Z`) - start) / 86_400_000) + 1
}

export const browseColumns = [
  'front',
  'tags',
  'status',
  'due',
  'position',
  'lapses',
  'deck',
  'interval',
] as const
export type BrowseColumn = (typeof browseColumns)[number]

export const browseOrders = [
  'created',
  'due',
  'position',
  'front',
  'deck',
  'interval',
  'lapses',
] as const
export type BrowseOrder = (typeof browseOrders)[number]

const topicFilters = ['all', 'with', 'without'] as const
export type TopicFilter = (typeof topicFilters)[number]

export const topicOrders = [
  'mastery',
  'name',
  'cards',
  'due',
  'materials',
  'recent',
  'studied',
] as const
export type TopicOrder = (typeof topicOrders)[number]

const topicViews = ['grid', 'list'] as const
export type TopicView = (typeof topicViews)[number]

export const editorModes = ['write', 'split', 'preview'] as const
export type EditorMode = (typeof editorModes)[number]

export const deckSorts = ['due', 'name', 'studied', 'maturity'] as const
export type DeckSort = (typeof deckSorts)[number]
