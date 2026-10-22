export interface ViewedDocument {
  id: string
  topicId: string
  title: string
  blobId: string
}

export interface PageMark {
  key: string
  start: number
  end: number
  kind: 'highlight' | 'match'
  active?: boolean
}

/** Highlights are ranges of the page's text (`pageText`). */
export interface PageSelection {
  start: number
  end: number
  text: string
}

/** A selection placed over the surface, where its menu shows. */
export type PlacedSelection = PageSelection & { x: number; y: number }
