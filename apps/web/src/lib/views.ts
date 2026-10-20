import type {
  BrowseColumn,
  BrowseOrder,
  DeckSort,
  StatsRange,
  TopicFilter,
  TopicOrder,
  TopicView,
  UiService,
} from '@keiko/commands'
import { useSyncExternalStore } from 'react'

/**
 * How screens show their content on this device (`ui.*` commands, choices remembered between
 * visits): kept per library in the browser's storage, a convenience that can be lost (a private
 * window, cleared data).
 */
export interface Views {
  /** Whether the app's sidebar shows its labels, or icons only. */
  'sidebar.expanded': boolean
  'home.deckSort': DeckSort
  'browse.sort': { by: BrowseOrder; descending?: boolean }
  'browse.columns': BrowseColumn[]
  'browse.editor': { open: boolean; width: number }
  /** The deck and note type the last card was added with. */
  'newCard.deck': string | null
  'newCard.noteType': string
  /** The deck last shown on Decks. */
  'decks.selected': string | null
  'topics.filter': TopicFilter
  'topics.sort': { by: TopicOrder; descending?: boolean }
  'topics.view': TopicView
  /** The topics expanded in the tree. */
  'topicTree.open': string[]
  /** Whether the topic page shows the tree beside it. */
  'topic.sidePanel': boolean
  /** The tree's width beside a topic or its document, in pixels. */
  'topic.sidePanelWidth': number
  /** Whether Ask AI shows its list of chats beside the chat. */
  'ai.chatList': boolean
  /** The chat list's width, in pixels. */
  'ai.chatListWidth': number
  /** Whether Settings shows its list of sections beside the section. */
  'settings.menu': boolean
  /** The list of sections' width, in pixels. */
  'settings.menuWidth': number
  /** The chat Ask AI showed last on this device: opening Ask AI opens it again. */
  'ai.lastChat': string | null
  /** What's typed in each chat and not sent yet, by chat id (`new`: a new chat's). */
  'ai.drafts': Record<string, string>
  /** The document viewer's zoom (1 is the page at its reading width). */
  'doc.zoom': number
  /** The last screen shown, for "Open on: Last screen". */
  'app.lastScreen': string
  'stats.range': StatsRange
  /** A deck's or a topic's stats; neither: everything. */
  'stats.scope': { deckId?: string; topicId?: string }
  /** The commands run last from the palette, newest first. */
  'palette.recent': string[]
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
  'topics.filter': 'all',
  // Best known first.
  'topics.sort': { by: 'mastery', descending: true },
  'topics.view': 'grid',
  'topicTree.open': [],
  'topic.sidePanel': true,
  'topic.sidePanelWidth': 264,
  'ai.chatList': true,
  'ai.chatListWidth': 248,
  'settings.menu': true,
  'settings.menuWidth': 232,
  'ai.lastChat': null,
  'ai.drafts': {},
  'doc.zoom': 1,
  'app.lastScreen': '/',
  'stats.range': '1y',
  'stats.scope': {},
  'palette.recent': [],
}

let library = 'none'
const listeners = new Set<() => void>()
/** Values read, by key, so a read returns the same value until it changes. */
const cache = new Map<string, unknown>()
const key = (name: keyof Views) => `keiko.view.${library}.${name}`

/** The library the views belong to (set when it opens). */
export function viewsFor(libraryId: string) {
  library = libraryId
  cache.clear()
}

function read<K extends keyof Views>(name: K): Views[K] {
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

/** Remembers a view's value. */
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

/** The `ui` service's part that remembers views. */
export const setView: UiService['setView'] = (name, value) => saveView(name, value)

export function useView<K extends keyof Views>(name: K): Views[K] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => read(name),
  )
}
