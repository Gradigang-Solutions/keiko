import { derivedId } from '../hash.ts'
import type { TopicRow } from '../tables.ts'
import { isStatusTag, topicLineage } from './topics.ts'

export interface Topic {
  id: string
  path: string
  title: string | null
  description: string | null
  summary: string | null
  summaryDrafted: boolean
  pinned: boolean
  createdAt: number
  updatedAt: number
  rowIds: string[]
  tagged: boolean
  live: boolean
  exists: boolean
}

export interface TopicIndex {
  topics: Topic[]
  byPath: ReadonlyMap<string, Topic>
  byId: ReadonlyMap<string, Topic>
}

const holdsDetails = (row: TopicRow) =>
  !row.deleted &&
  (row.title !== null || row.description !== null || row.summary !== null || row.pinned)

// Any order of arrival picks the same row.
const rank = (row: TopicRow) => (holdsDetails(row) ? 0 : row.deleted ? 2 : 1)

function byPrecedence(a: TopicRow, b: TopicRow) {
  return rank(a) - rank(b) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

// A topic exists while a live note carries its path (or one under it), or while it holds live
// material or details. Rows sharing a path are one topic. Never depends on arrival order.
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
