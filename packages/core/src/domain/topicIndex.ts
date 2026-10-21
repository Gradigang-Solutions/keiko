import { derivedId } from '../hash.ts'
import type { TopicRow } from '../tables.ts'
import { isStatusTag, topicLineage } from './topics.ts'

/**
 * A topic as every reader sees it, derived from the current rows (`topicIndex`): its path, and
 * the details the user wrote about it, read from the topic rows at that path.
 */
export interface Topic {
  /**
   * The id of the row holding its details, else of its first row, else the id a row for its
   * path takes (`derivedId`, or the next free one when a renamed row has it).
   */
  id: string
  path: string
  title: string | null
  description: string | null
  summary: string | null
  /** The summary was written by the AI, until the user edits it. */
  summaryDrafted: boolean
  pinned: boolean
  /** When its first row was made (ms); 0 for a topic no row holds yet. */
  createdAt: number
  /** Its rows' last change (ms); 0 for a topic no row holds yet. */
  updatedAt: number
  /**
   * Every topic row at its path, deleted ones too, the one holding its details first. Material
   * in any of them is the topic's, and any of their ids names it.
   */
  rowIds: string[]
  /** A live note carries its path, or a path under it. */
  tagged: boolean
  /** A row at its path isn't deleted. */
  live: boolean
  /**
   * Whether it's a topic: tagged, or holding something of the user's (below). False for a row
   * made with nothing in it and no note tagged with it yet (`topic.create` with a path alone).
   */
  exists: boolean
}

export interface TopicIndex {
  /** Every topic, by path. */
  topics: Topic[]
  /** Every topic by path. */
  byPath: ReadonlyMap<string, Topic>
  /**
   * By its id and each of its rows' ids: every topic, and every path a row is at that makes no
   * topic (`exists` false), deleted rows' included.
   */
  byId: ReadonlyMap<string, Topic>
}

/** What a live row holds of the user's: a title, a description, a summary or a pin. */
const holdsDetails = (row: TopicRow) =>
  !row.deleted &&
  (row.title !== null || row.description !== null || row.summary !== null || row.pinned)

/**
 * The rows at one path, the one whose details the topic shows first: live rows holding details,
 * other live rows, deleted ones; then the oldest, then by id. Any order of arrival gives this one.
 */
const rank = (row: TopicRow) => (holdsDetails(row) ? 0 : row.deleted ? 2 : 1)

function byPrecedence(a: TopicRow, b: TopicRow) {
  return rank(a) - rank(b) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/**
 * The topics, derived from the current rows, never from the order they came in:
 *
 * - **A topic exists when a live note carries its path**, or a path under it (`a::b` makes `a`
 *   and `a::b`): a topic is a tag, as in Anki. Anki's status tags (`isStatusTag`) are never
 *   topics.
 * - **One no note carries still exists while it holds something of the user's**: live material,
 *   or a live row's title, description, summary or pin (and so do the topics above it). Nothing
 *   the user put in a topic goes out of sight because its cards went.
 * - A topic row holds the details; it doesn't make a topic by itself. A deleted row's details
 *   count for nothing (deleting a topic clears them), but its id still names the topic at its
 *   path, and material in it still counts.
 * - Rows sharing a path (two devices made or moved one there) are one topic: each detail from
 *   the first row that has it (`byPrecedence`), a pin from any, material from all.
 *
 * `tags`: every tag of a live note; `materialTopicIds`: the topic id of each live material.
 */
export function topicIndex(
  tags: Iterable<string>,
  rows: readonly TopicRow[],
  materialTopicIds: Iterable<string>,
): TopicIndex {
  const tagged = new Set<string>()
  for (const tag of tags)
    if (!isStatusTag(tag)) for (const path of topicLineage(tag)) tagged.add(path)
  const withMaterial = new Set(materialTopicIds)
  const rowsAt = new Map<string, TopicRow[]>()
  for (const row of rows) {
    if (isStatusTag(row.path)) continue
    const at = rowsAt.get(row.path) ?? []
    at.push(row)
    rowsAt.set(row.path, at)
  }
  const held = new Set<string>()
  for (const [path, at] of rowsAt) {
    if (at.some((row) => holdsDetails(row) || withMaterial.has(row.id))) {
      for (const above of topicLineage(path)) held.add(above)
    }
  }
  const ids = new Set(rows.map((row) => row.id))
  /** The id a row for `path` would take: as `namedId` gives it, else the next one free. */
  const freeId = (path: string) => {
    let id = derivedId(`topics:${path}`)
    for (let n = 1; ids.has(id); n++) id = derivedId(`topics:${path}#${n}`)
    return id
  }
  const topicAt = (path: string, at: readonly TopicRow[]): Topic => {
    const sorted = at.toSorted(byPrecedence)
    const live = sorted.filter((row) => !row.deleted)
    const first = <K extends 'title' | 'description' | 'summary'>(field: K) =>
      live.find((row) => row[field] !== null)
    const summary = first('summary')
    return {
      id: sorted[0]?.id ?? freeId(path),
      path,
      title: first('title')?.title ?? null,
      description: first('description')?.description ?? null,
      summary: summary?.summary ?? null,
      summaryDrafted: summary?.summaryDrafted === true,
      pinned: live.some((row) => row.pinned),
      createdAt: sorted.length ? Math.min(...sorted.map((row) => row.createdAt)) : 0,
      updatedAt: sorted.length ? Math.max(...sorted.map((row) => row.updatedAt)) : 0,
      rowIds: sorted.map((row) => row.id),
      tagged: tagged.has(path),
      live: live.length > 0,
      exists: tagged.has(path) || held.has(path),
    }
  }
  const paths = [...new Set([...tagged, ...held])].toSorted()
  const topics = paths.map((path) => topicAt(path, rowsAt.get(path) ?? []))
  const byPath = new Map(topics.map((topic) => [topic.path, topic]))
  const byId = new Map<string, Topic>()
  for (const [path, at] of rowsAt) {
    const topic = byPath.get(path) ?? topicAt(path, at)
    for (const id of topic.rowIds) byId.set(id, topic)
  }
  for (const topic of topics) byId.set(topic.id, topic)
  return { topics, byPath, byId }
}
