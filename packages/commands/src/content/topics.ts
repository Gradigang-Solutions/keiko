import {
  isStatusTag,
  isWithinTopic,
  rebaseTopicPath,
  topicLineage,
  type NoteRow,
  type Topic,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { defineCommand } from '../define.ts'
import { CommandError } from '../errors.ts'
import { removeMaterial } from './material.ts'
import {
  entityId,
  liveNotes,
  newId,
  newTopicPath,
  requireTopic,
  topicAt,
  topicsIndex,
  unusedTopics,
} from './lookup.ts'
import { namedId, runTime } from './writes.ts'

/*
 * A topic is a tag: it exists while a live note carries its path (or one under it), or while it
 * holds something of the user's (`topicIndex`). Its rows hold its details; the commands here
 * write them and retag notes, and whether a topic is there follows.
 */

/**
 * Makes a row for every path (and its ancestors) that has no topic yet, through `topic.create`,
 * so they're part of the caller's undo step and a proposal shows them as new. Returns their ids.
 */
export async function ensureTopics(
  ctx: CommandContext,
  paths: readonly string[],
): Promise<string[]> {
  // Anki's status tags stay tags.
  const topical = paths.filter((path) => !isStatusTag(path))
  if (topical.length === 0) return []
  const lineages = [...new Set(topical.flatMap(topicLineage))]
  const index = await topicsIndex(ctx.store)
  const found = await ctx.store.whereMany('topics', 'path', lineages)
  const existing = new Set(
    lineages.filter((path, i) => index.byPath.has(path) || found[i]!.some((row) => !row.deleted)),
  )
  const created: string[] = []
  for (const path of topical) {
    for (const lineage of topicLineage(path)) {
      if (existing.has(lineage)) continue
      const { topicId } = (await ctx.execute('topic.create', { path: lineage })) as {
        topicId: string
      }
      existing.add(lineage)
      created.push(topicId)
    }
  }
  return created
}

/** A topic row deleted: it stays, marked, with its details cleared (they'd count for nothing). */
export const deleteTopic = (ctx: CommandContext, row: TopicRow) => {
  const { summaryDrafted: _drafted, ...rest } = row
  return ctx.store.put('topics', {
    ...rest,
    deleted: true,
    title: null,
    description: null,
    summary: null,
    pinned: false,
    updatedAt: runTime(ctx),
  })
}

/** What the user writes about a topic. */
interface Details {
  title: string | null
  description: string | null
  summary: string | null
  summaryDrafted: boolean
  pinned: boolean
}

/**
 * Writes a topic's details onto its row: the live one holding them, revived or made when it has
 * none (a topic its notes' tags make). Other live rows at its path (two devices made one there)
 * fold into it. `touched`: the change dates the topic (`updatedAt`); a pin doesn't.
 */
async function writeTopic(
  ctx: CommandContext,
  topic: Topic,
  changes: Partial<Details>,
  touched = true,
) {
  const rows = (await ctx.store.getMany('topics', topic.rowIds)).flatMap((row) => row ?? [])
  const live = rows.filter((row) => !row.deleted)
  const own = rows.find((row) => row.id === topic.id)
  const details: Details = { ...topic, ...changes }
  if (own && !own.deleted && live.length === 1) {
    const same = (Object.keys(changes) as (keyof Details)[]).every(
      (key) => (key === 'summaryDrafted' ? own.summaryDrafted === true : own[key]) === details[key],
    )
    if (same) return
  }
  const { summaryDrafted: _drafted, ...base } = own ?? ({} as Partial<TopicRow>)
  await ctx.store.put('topics', {
    ...base,
    id: topic.id,
    deleted: false,
    path: topic.path,
    title: details.title,
    description: details.description,
    summary: details.summary,
    ...(details.summary !== null && details.summaryDrafted
      ? { summaryDrafted: true as const }
      : {}),
    pinned: details.pinned,
    // A row a deleted one comes back as starts as new.
    createdAt: own && !own.deleted ? own.createdAt : ctx.clock.now(),
    updatedAt: touched || !own ? runTime(ctx) : own.updatedAt,
  })
  for (const row of live) if (row.id !== topic.id) await deleteTopic(ctx, row)
}

/** The id material for a topic goes under: its own, a row made for it when it has none. */
export async function materialTopicId(ctx: CommandContext, topic: Topic) {
  if (topic.rowIds.length === 0) await writeTopic(ctx, topic, {})
  return topic.id
}

/** The rows at or under `root`, deleted ones too, shallowest first. */
async function rowsWithin(ctx: CommandContext, root: string): Promise<TopicRow[]> {
  return (await ctx.store.all('topics'))
    .filter((row) => isWithinTopic(row.path, root))
    .toSorted((a, b) => a.path.length - b.path.length)
}

/**
 * Removes the rows the cards' tags reached that make no topic any more (`unusedTopics`): what a
 * deck's deletion leaves behind.
 */
export async function removeTopicsLeftBy(ctx: CommandContext, tags: readonly string[]) {
  const paths = [...new Set(tags.flatMap(topicLineage))]
  const rows = (await ctx.store.whereMany('topics', 'path', paths)).flat()
  for (const row of await unusedTopics(ctx.store, rows)) await deleteTopic(ctx, row)
}

/** Rewrites every note tag under `from` to sit under `to`. Returns how many notes changed. */
async function retag(
  ctx: CommandContext,
  notes: readonly NoteRow[],
  from: string,
  to: string | null,
) {
  let retagged = 0
  for (const note of notes) {
    const remove = note.tags.filter((tag) => isWithinTopic(tag, from))
    if (remove.length === 0) continue
    const add =
      to === null
        ? []
        : remove
            .map((tag) => rebaseTopicPath(tag, from, to))
            .filter((tag, i, all) => !note.tags.includes(tag) && all.indexOf(tag) === i)
    const tags = [...new Set([...note.tags.filter((tag) => !remove.includes(tag)), ...add])]
    await ctx.store.put('notes', { ...note, tags: tags.toSorted() })
    retagged++
  }
  return retagged
}

const optionalText = z
  .string()
  .transform((value) => value.trim() || null)
  .optional()

/** When merging `from` into `into`: the title, description, summary and pin `into` lacks. */
function detailsKept(from: Topic, into: Topic): Partial<Details> {
  const changes: Partial<Details> = {}
  for (const field of ['title', 'description', 'summary'] as const) {
    if (into[field] === null && from[field] !== null) changes[field] = from[field]
  }
  if (changes.summary && from.summaryDrafted) changes.summaryDrafted = true
  if (from.pinned && !into.pinned) changes.pinned = true
  return changes
}

export const topicCreate = defineCommand({
  id: 'topic.create',
  title: 'New topic',
  schema: z.object({
    path: newTopicPath,
    title: optionalText,
    summary: z.string().optional(),
    /** Chosen by the caller to make retries safe (and to refer to it in a proposal). */
    topicId: newId.optional(),
  }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'create', creates: 'topics' },
  async execute({ path, title, summary, topicId: requested }, ctx) {
    if (requested) {
      const made = await ctx.store.get('topics', requested)
      // A deleted one is created again under its id, so redo (and a retried proposal) works.
      if (made && !made.deleted) return { topicId: requested }
    }
    // Topics are identified by path: creating one that has a row returns it. Made on two
    // devices, it's one topic once they sync (its id comes from its path).
    const found = await topicAt(ctx.store, path)
    if (found?.live) {
      // Fills a title or summary the topic doesn't have yet; never overwrites one.
      const changes: Partial<Details> = {}
      if (title && found.title === null) changes.title = title
      if (summary?.trim() && found.summary === null) {
        changes.summary = summary
        if (ctx.drafting) changes.summaryDrafted = true
      }
      if (Object.keys(changes).length > 0) await writeTopic(ctx, found, changes)
      return { topicId: found.id }
    }
    // A row for it and each ancestor without one: where their details go. A topic its notes'
    // tags make keeps its id.
    const index = await topicsIndex(ctx.store)
    let topicId = ''
    for (const ancestor of topicLineage(path)) {
      const rows = await ctx.store.where('topics', 'path', ancestor)
      if (rows.some((row) => !row.deleted)) continue
      const isLeaf = ancestor === path
      const known = index.byPath.get(ancestor) ?? (rows[0] && index.byId.get(rows[0].id))
      topicId =
        isLeaf && requested
          ? requested
          : (known?.id ??
            (await namedId(ctx, 'topics', ancestor, (topic) => topic.path === ancestor)))
      await ctx.store.put('topics', {
        id: topicId,
        deleted: false,
        updatedAt: runTime(ctx),
        path: ancestor,
        title: isLeaf ? (title ?? null) : null,
        description: null,
        summary: isLeaf && summary?.trim() ? summary : null,
        ...(isLeaf && summary?.trim() && ctx.drafting ? { summaryDrafted: true as const } : {}),
        pinned: false,
        createdAt: ctx.clock.now(),
      })
    }
    return { topicId }
  },
})

export const topicUpdate = defineCommand({
  id: 'topic.update',
  title: 'Edit topic details',
  schema: z
    .object({ topicId: entityId, title: optionalText, description: optionalText })
    .refine((p) => p.title !== undefined || p.description !== undefined, 'Nothing to update'),
  writes: true,
  ai: 'propose',
  async execute({ topicId, title, description }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    const changes: Partial<Details> = {}
    if (title !== undefined && title !== topic.title) changes.title = title
    if (description !== undefined && description !== topic.description) {
      changes.description = description
    }
    if (Object.keys(changes).length > 0) await writeTopic(ctx, topic, changes)
  },
})

export const topicSummaryUpdate = defineCommand({
  id: 'topic.summary.update',
  title: 'Edit summary',
  schema: z.object({ topicId: entityId, markdown: z.string() }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'summary' },
  async execute({ topicId, markdown }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    const summary = markdown.trim() ? markdown : null
    if (summary === topic.summary) return
    // The AI's summary stays its draft; the user's edit makes it theirs.
    await writeTopic(ctx, topic, { summary, summaryDrafted: summary !== null && ctx.drafting })
  },
})

export const topicRename = defineCommand({
  id: 'topic.rename',
  title: 'Rename / re-parent topic',
  schema: z.object({ topicId: entityId, path: newTopicPath }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rename' },
  async execute({ topicId, path }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    if (path === topic.path) return { retaggedNotes: 0 }
    if (isWithinTopic(path, topic.path)) {
      throw new CommandError('failed', `Can't move ${topic.path} inside itself`)
    }
    // The topic and its subtopics move: their rows (details, material) and their notes' tags.
    const { topics } = await topicsIndex(ctx.store)
    const moving = [
      topic.path,
      ...topics.map((t) => t.path).filter((p) => isWithinTopic(p, topic.path)),
    ]
    for (const from of moving) {
      const target = rebaseTopicPath(from, topic.path, path)
      if (topics.some((other) => other.path === target)) {
        throw new CommandError('failed', `Topic ${target} already exists; merge the topics instead`)
      }
    }
    for (const row of await rowsWithin(ctx, topic.path)) {
      const target = rebaseTopicPath(row.path, topic.path, path)
      await ctx.store.put('topics', { ...row, path: target, updatedAt: runTime(ctx) })
    }
    const retaggedNotes = await retag(ctx, await liveNotes(ctx.store), topic.path, path)
    return { retaggedNotes }
  },
})

export const topicMerge = defineCommand({
  id: 'topic.merge',
  title: 'Merge topics',
  schema: z.object({ sourceId: entityId, targetId: entityId }),
  writes: true,
  confirm: true,
  ai: 'propose',
  impact: { kind: 'merge' },
  async execute({ sourceId, targetId }, ctx) {
    const index = await topicsIndex(ctx.store)
    const source = index.byId.get(sourceId)
    if (!source) throw new CommandError('notFound', `No topic ${sourceId}`)
    // Merged already: no note carries it and nothing is left in it.
    if (!source.exists && !source.live) return { retaggedNotes: 0 }
    const target = await requireTopic(ctx.store, targetId)
    if (target.path === source.path) return { retaggedNotes: 0 }
    if (isWithinTopic(target.path, source.path)) {
      throw new CommandError('failed', `Can't merge ${source.path} into itself or a subtopic`)
    }
    const within = [
      source,
      ...index.topics.filter((t) => t.path !== source.path && isWithinTopic(t.path, source.path)),
    ].toSorted((a, b) => a.path.length - b.path.length)
    const materials = (await ctx.store.all('materials')).filter((m) => !m.deleted)
    for (const t of within) {
      const path = rebaseTopicPath(t.path, source.path, target.path)
      // The topic there, or a row made there with nothing in it yet.
      const [here] = (await ctx.store.where('topics', 'path', path)).filter((row) => !row.deleted)
      const existing =
        path === target.path
          ? target
          : (index.byPath.get(path) ?? (here && index.byId.get(here.id)))
      const rows = (await ctx.store.getMany('topics', t.rowIds)).flatMap((row) => row ?? [])
      if (existing) {
        // Folds into the topic there: the details it lacks, the material, then its rows go.
        const own = materials.filter((m) => t.rowIds.includes(m.topicId))
        const changes = detailsKept(t, existing)
        if (Object.keys(changes).length > 0) await writeTopic(ctx, existing, changes)
        else if (own.length > 0) await materialTopicId(ctx, existing)
        for (const material of own) {
          await ctx.store.put('materials', { ...material, topicId: existing.id })
        }
        for (const row of rows) if (!row.deleted) await deleteTopic(ctx, row)
      } else {
        for (const row of rows) {
          await ctx.store.put('topics', { ...row, path, updatedAt: runTime(ctx) })
        }
      }
    }
    const retaggedNotes = await retag(ctx, await liveNotes(ctx.store), source.path, target.path)
    return { retaggedNotes }
  },
})

export const topicDelete = defineCommand({
  id: 'topic.delete',
  title: 'Delete topic',
  schema: z.object({
    topicId: entityId,
    /**
     * Not read any more: a topic is its notes' tags, so deleting it always untags them. Kept so
     * older callers' params (and undo histories) still pass.
     */
    untagNotes: z.boolean().optional(),
  }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ topicId }, ctx) {
    const topic = (await topicsIndex(ctx.store)).byId.get(topicId)
    if (!topic) throw new CommandError('notFound', `No topic ${topicId}`)
    if (!topic.exists && !topic.live) return
    // The topic and its subtopics: their material, their details and their notes' tags.
    const rows = await rowsWithin(ctx, topic.path)
    const ids = new Set(rows.map((row) => row.id))
    for (const material of await ctx.store.all('materials')) {
      if (ids.has(material.topicId) && !material.deleted) await removeMaterial(ctx, material)
    }
    for (const row of rows.toReversed()) if (!row.deleted) await deleteTopic(ctx, row)
    // A topic only its notes' tags made gets a row, deleted, so its id still names it.
    if (!ids.has(topic.id)) {
      await ctx.store.put('topics', {
        id: topic.id,
        deleted: true,
        path: topic.path,
        title: null,
        description: null,
        summary: null,
        pinned: false,
        createdAt: ctx.clock.now(),
        updatedAt: runTime(ctx),
      })
    }
    await retag(ctx, await liveNotes(ctx.store), topic.path, null)
  },
})

/**
 * Removes those of the topic rows that make no topic (`topic.unused.list`); the rest stay.
 */
export const topicUnusedDelete = defineCommand({
  id: 'topic.unused.delete',
  title: 'Remove unused topics',
  schema: z.object({ topicIds: z.array(entityId).min(1) }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ topicIds }, ctx) {
    const rows = (await ctx.store.getMany('topics', topicIds)).flatMap((t) => (t ? [t] : []))
    const unused = await unusedTopics(ctx.store, rows)
    for (const row of unused) await deleteTopic(ctx, row)
    return { removed: unused.length }
  },
})

async function setPinned(ctx: CommandContext, topicId: string, pinned: boolean) {
  const topic = await requireTopic(ctx.store, topicId)
  if (topic.pinned !== pinned) await writeTopic(ctx, topic, { pinned }, false)
}

export const topicPin = defineCommand({
  id: 'topic.pin',
  title: 'Pin topic',
  schema: z.object({ topicId: entityId }),
  writes: true,
  ai: 'propose',
  execute: ({ topicId }, ctx) => setPinned(ctx, topicId, true),
})

export const topicUnpin = defineCommand({
  id: 'topic.unpin',
  title: 'Unpin topic',
  schema: z.object({ topicId: entityId }),
  writes: true,
  ai: 'propose',
  execute: ({ topicId }, ctx) => setPinned(ctx, topicId, false),
})
