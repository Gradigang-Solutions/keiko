import {
  isWithinTopic,
  rebaseTopicPath,
  topicLineage,
  type NoteRow,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { defineCommand } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import { removeMaterial } from './material.ts'
import {
  entityId,
  liveNotes,
  liveTopics,
  newId,
  requireTopic,
  topicAt,
  topicPath,
  topicSnapshotOf,
  unlessDeleted,
} from './lookup.ts'

/**
 * Makes sure a topic exists for every path (and its ancestors), creating the missing ones through
 * `topic.create` so they're part of the caller's undo step. Returns the ids it created.
 */
export async function ensureTopics(
  ctx: CommandContext,
  paths: readonly string[],
): Promise<string[]> {
  // The topics at these paths and above, not every topic: a note's tags are a few paths.
  const lineages = [...new Set(paths.flatMap(topicLineage))]
  const found = await ctx.store.whereMany('topics', 'path', lineages)
  const existing = new Set(lineages.filter((_, i) => found[i]!.some((topic) => !topic.deleted)))
  const created: string[] = []
  for (const path of paths) {
    for (const lineage of topicLineage(path)) {
      if (existing.has(lineage)) continue
      const { topicId } = (await ctx.execute(
        'topic.create',
        { path: lineage },
        { idScope: `topic:${lineage}` },
      )) as {
        topicId: string
      }
      existing.add(lineage)
      created.push(topicId)
    }
  }
  return created
}

/** Topics at or under `root`, shallowest first. */
function subtree(topics: readonly TopicRow[], root: string): TopicRow[] {
  return topics
    .filter((topic) => isWithinTopic(topic.path, root))
    .toSorted((a, b) => a.path.length - b.path.length)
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
    await ctx.store.emit('NoteTagsChanged', note.id, { add, remove })
    retagged++
  }
  return retagged
}

const optionalText = z
  .string()
  .transform((value) => value.trim() || null)
  .optional()

/** When merging `from` into `into`: keeps the title, description, summary and pin `into` lacks. */
async function keepDetails(ctx: CommandContext, from: TopicRow, into: TopicRow) {
  const changes: { title?: string | null; description?: string | null; summary?: string | null } =
    {}
  const previous: typeof changes = {}
  for (const field of ['title', 'description', 'summary'] as const) {
    if (into[field] === null && from[field] !== null) {
      changes[field] = from[field]
      previous[field] = null
    }
  }
  if (Object.keys(changes).length > 0) {
    await ctx.store.emit('TopicUpdated', into.id, { ...changes, previous })
  }
  if (from.pinned && !into.pinned) await ctx.store.emit('TopicPinned', into.id, { pinned: true })
}

export const topicCreate = defineCommand({
  id: 'topic.create',
  title: 'New topic',
  schema: z.object({
    path: topicPath,
    title: optionalText,
    summary: z.string().optional(),
    /** Chosen by the caller to make retries safe (and to refer to it in a proposal). */
    topicId: newId.optional(),
  }),
  flags: ['S', 'U', 'P'],
  async execute({ path, title, summary, topicId: requested }, ctx) {
    if (requested) {
      const made = await ctx.store.get('topics', requested)
      // A deleted one is created again under its id, so redo (and a retried proposal) works.
      if (made && !made.deleted) return { topicId: requested }
    }
    // Topics are identified by path: creating one that exists returns it (two devices creating
    // the same topic agree).
    const found = await topicAt(ctx.store, path)
    if (found) {
      // Fills a title or summary the topic doesn't have yet; never overwrites one.
      const changes: { title?: string | null; summary?: string | null } = {}
      if (title && found.title === null) changes.title = title
      if (summary?.trim() && found.summary === null) changes.summary = summary
      const previous = Object.fromEntries(Object.keys(changes).map((k) => [k, null]))
      if (Object.keys(changes).length > 0) {
        await ctx.store.emit('TopicUpdated', found.id, { ...changes, previous })
      }
      return { topicId: found.id }
    }
    const lineage = topicLineage(path)
    const existing = new Set((await liveTopics(ctx.store)).map((topic) => topic.path))
    let topicId = ''
    for (const ancestor of lineage) {
      if (existing.has(ancestor)) continue
      const isLeaf = ancestor === path
      topicId = isLeaf && requested ? requested : ctx.ids.next(`topic:${ancestor}`)
      await ctx.store.emit('TopicCreated', topicId, {
        topic: {
          path: ancestor,
          title: isLeaf ? (title ?? null) : null,
          description: null,
          summary: isLeaf && summary?.trim() ? summary : null,
          pinned: false,
          createdAt: ctx.clock.now(),
        },
      })
    }
    return { topicId }
  },
  undo: undoByRevert,
})

export const topicUpdate = defineCommand({
  id: 'topic.update',
  title: 'Edit topic details',
  schema: z
    .object({ topicId: entityId, title: optionalText, description: optionalText })
    .refine((p) => p.title !== undefined || p.description !== undefined, 'Nothing to update'),
  flags: ['S', 'U', 'P'],
  async execute({ topicId, title, description }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    const changes: { title?: string | null; description?: string | null } = {}
    const previous: typeof changes = {}
    if (title !== undefined && title !== topic.title) {
      changes.title = title
      previous.title = topic.title
    }
    if (description !== undefined && description !== topic.description) {
      changes.description = description
      previous.description = topic.description
    }
    if (Object.keys(changes).length > 0) {
      await ctx.store.emit('TopicUpdated', topicId, { ...changes, previous })
    }
  },
  undo: undoByRevert,
})

export const topicSummaryUpdate = defineCommand({
  id: 'topic.summary.update',
  title: 'Edit summary',
  schema: z.object({ topicId: entityId, markdown: z.string() }),
  flags: ['S', 'U', 'P'],
  async execute({ topicId, markdown }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    const summary = markdown.trim() ? markdown : null
    if (summary === topic.summary) return
    await ctx.store.emit('TopicUpdated', topicId, { summary, previous: { summary: topic.summary } })
  },
  undo: undoByRevert,
})

export const topicRename = defineCommand({
  id: 'topic.rename',
  title: 'Rename / re-parent topic',
  schema: z.object({ topicId: entityId, path: topicPath }),
  flags: ['S', 'U', 'P'],
  async execute({ topicId, path }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    if (path === topic.path) return { retaggedNotes: 0 }
    if (isWithinTopic(path, topic.path)) {
      throw new CommandError('failed', `Can't move ${topic.path} inside itself`)
    }
    const topics = await liveTopics(ctx.store)
    const moving = subtree(topics, topic.path)
    for (const t of moving) {
      const target = rebaseTopicPath(t.path, topic.path, path)
      if (topics.some((other) => other.path === target)) {
        throw new CommandError('failed', `Topic ${target} already exists; merge the topics instead`)
      }
    }
    const lineage = topicLineage(path)
    await ensureTopics(ctx, lineage.length > 1 ? [lineage.at(-2)!] : [])
    for (const t of moving) {
      const target = rebaseTopicPath(t.path, topic.path, path)
      await ctx.store.emit('TopicRenamed', t.id, { path: target, previous: t.path })
    }
    const retaggedNotes = await retag(ctx, await liveNotes(ctx.store), topic.path, path)
    return { retaggedNotes }
  },
  undo: undoByRevert,
})

export const topicMerge = defineCommand({
  id: 'topic.merge',
  title: 'Merge topics',
  schema: z.object({ sourceId: entityId, targetId: entityId }),
  flags: ['S', 'U', 'D'],
  async execute({ sourceId, targetId }, ctx) {
    const source = await unlessDeleted(ctx.store, 'topics', sourceId)
    if (!source) return { retaggedNotes: 0 }
    const target = await requireTopic(ctx.store, targetId)
    if (isWithinTopic(target.path, source.path)) {
      throw new CommandError('failed', `Can't merge ${source.path} into itself or a subtopic`)
    }
    const topics = await liveTopics(ctx.store)
    for (const t of subtree(topics, source.path)) {
      const path = rebaseTopicPath(t.path, source.path, target.path)
      const existing = topics.find((other) => other.path === path)
      if (existing) {
        await keepDetails(ctx, t, existing)
        for (const material of await ctx.store.all('materials')) {
          if (material.topicId !== t.id || material.deleted) continue
          await ctx.store.emit('MaterialUpdated', material.id, {
            topicId: existing.id,
            previous: { topicId: t.id },
          })
        }
        await ctx.store.emit('TopicDeleted', t.id, { topic: topicSnapshotOf(t) })
      } else {
        await ctx.store.emit('TopicRenamed', t.id, { path, previous: t.path })
      }
    }
    const retaggedNotes = await retag(ctx, await liveNotes(ctx.store), source.path, target.path)
    return { retaggedNotes }
  },
  undo: undoByRevert,
})

export const topicDelete = defineCommand({
  id: 'topic.delete',
  title: 'Delete topic',
  schema: z.object({ topicId: entityId, untagNotes: z.boolean() }),
  flags: ['S', 'U', 'D'],
  async execute({ topicId, untagNotes }, ctx) {
    const topic = await unlessDeleted(ctx.store, 'topics', topicId)
    if (!topic) return
    const doomed = subtree(await liveTopics(ctx.store), topic.path).toReversed()
    const doomedIds = new Set(doomed.map((t) => t.id))
    for (const material of await ctx.store.all('materials')) {
      if (doomedIds.has(material.topicId) && !material.deleted) await removeMaterial(ctx, material)
    }
    for (const t of doomed) {
      await ctx.store.emit('TopicDeleted', t.id, { topic: topicSnapshotOf(t) })
    }
    if (untagNotes) await retag(ctx, await liveNotes(ctx.store), topic.path, null)
  },
  undo: undoByRevert,
})

async function setPinned(ctx: CommandContext, topicId: string, pinned: boolean) {
  const topic = await requireTopic(ctx.store, topicId)
  if (topic.pinned !== pinned) await ctx.store.emit('TopicPinned', topicId, { pinned })
}

export const topicPin = defineCommand({
  id: 'topic.pin',
  title: 'Pin topic',
  schema: z.object({ topicId: entityId }),
  flags: ['S', 'U', 'P'],
  execute: ({ topicId }, ctx) => setPinned(ctx, topicId, true),
  undo: undoByRevert,
})

export const topicUnpin = defineCommand({
  id: 'topic.unpin',
  title: 'Unpin topic',
  schema: z.object({ topicId: entityId }),
  flags: ['S', 'U', 'P'],
  execute: ({ topicId }, ctx) => setPinned(ctx, topicId, false),
  undo: undoByRevert,
})
