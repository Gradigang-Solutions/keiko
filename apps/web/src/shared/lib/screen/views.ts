import type {
  BrowseColumn,
  BrowseOrder,
  DeckSort,
  StatsRange,
  TopicFilter,
  TopicOrder,
  TopicView,
} from '@keiko/commands'

// Kept per library in localStorage: a convenience that can be lost (private window, cleared data).
export interface Views {
  'sidebar.expanded': boolean
  'home.deckSort': DeckSort
  'browse.sort': { by: BrowseOrder; descending?: boolean }
  'browse.columns': BrowseColumn[]
  'browse.editor': { open: boolean; width: number }
  'newCard.deck': string | null
  'newCard.noteType': string
  'decks.selected': string | null
  'decks.folded': string[]
  'topics.filter': TopicFilter
  'topics.sort': { by: TopicOrder; descending?: boolean }
  'topics.view': TopicView
  'topicTree.open': string[]
  'topic.sidePanel': boolean
  'topic.sidePanelWidth': number
  'ai.chatList': boolean
  'ai.chatListWidth': number
  'ai.lastChat': string | null
  /** By chat id; `new` is a new chat's. */
  'ai.drafts': Record<string, string>
  /** 1 is the page at its reading width. */
  'doc.zoom': number
  'app.lastScreen': string
  'stats.range': StatsRange
  'stats.scope': { deckId?: string; topicId?: string }
  'palette.recent': string[]
  'streak.shownDay': string | null
  'admin.access': { userId: string; admin: boolean } | null
}

const defaults: Views = {
  'sidebar.expanded': true,
  'home.deckSort': 'due',
  'browse.sort': { by: 'created' },
  'browse.columns': ['front', 'tags', 'status', 'due', 'lapses', 'deck', 'interval'],
  'browse.editor': { open: true, width: 440 },
  'newCard.deck': null,
  'newCard.noteType': 'basic',
  'decks.selected': null,
  'decks.folded': [],
  'topics.filter': 'all',
  'topics.sort': { by: 'mastery', descending: true },
  'topics.view': 'grid',
  'topicTree.open': [],
  'topic.sidePanel': true,
  'topic.sidePanelWidth': 264,
  'ai.chatList': true,
  'ai.chatListWidth': 248,
  'ai.lastChat': null,
  'ai.drafts': {},
  'doc.zoom': 1,
  'app.lastScreen': '/',
  'stats.range': '1y',
  'stats.scope': {},
  'palette.recent': [],
  'streak.shownDay': null,
  'admin.access': null,
}

let library = 'none'
const listeners = new Set<() => void>()
// `useSyncExternalStore` needs the same value until it changes.
const cache = new Map<string, unknown>()
const key = (name: keyof Views) => `keiko.view.${library}.${name}`

const shared = 'keiko.view.none.'

export function viewsFor(libraryId: string) {
  library = libraryId
  cache.clear()
  // Before views were kept per library they were all under `none`: the library open takes them.
  try {
    for (const stored of Object.keys(localStorage)) {
      if (!stored.startsWith(shared)) continue
      const name = stored.slice(shared.length)
      const own = `keiko.view.${libraryId}.${name}`
      if (name in defaults && localStorage.getItem(own) === null) {
        localStorage.setItem(own, localStorage.getItem(stored)!)
      }
      localStorage.removeItem(stored)
    }
  } catch {
    // Storage unavailable: nothing to take over.
  }
}

export function readView<K extends keyof Views>(name: K): Views[K] {
  const k = key(name)
  if (cache.has(k)) return cache.get(k) as Views[K]
  let value: Views[K] = defaults[name]
  try {
    const stored = localStorage.getItem(k)
    if (stored !== null) {
      try {
        value = JSON.parse(stored) as Views[K]
      } catch {
        // Written before views were JSON: a plain string.
        value = stored as Views[K]
      }
    }
  } catch {
    // Storage unavailable: the default.
  }
  cache.set(k, value)
  return value
}

export function saveView<K extends keyof Views>(name: K, value: Views[K]) {
  const k = key(name)
  cache.set(k, value)
  try {
    localStorage.setItem(k, JSON.stringify(value))
  } catch {
    // Storage unavailable: the choice holds until the page is left.
  }
  for (const listener of listeners) listener()
}

export function subscribeViews(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
