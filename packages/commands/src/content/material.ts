import { materialKinds, type HighlightRow, type MaterialRow } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId, newId, requireTopic, unlessDeleted } from './lookup.ts'
import { materialTopicId } from './topics.ts'

export async function requireMaterial(ctx: CommandContext, id: string): Promise<MaterialRow> {
  const material = await ctx.store.get('materials', id)
  if (!material || material.deleted) throw new CommandError('notFound', `No material ${id}`)
  return material
}

/** A highlight deleted: it stays, marked, without its text and note. */
const deleteHighlight = (ctx: CommandContext, highlight: HighlightRow) =>
  ctx.store.put('highlights', { ...highlight, deleted: true, text: '', note: null })

/** Removes material and its highlights (used by topic deletion too). */
export async function removeMaterial(ctx: CommandContext, material: MaterialRow) {
  for (const highlight of await ctx.store.where('highlights', 'materialId', material.id)) {
    if (!highlight.deleted) await deleteHighlight(ctx, highlight)
  }
  // It stays, marked, without a note's text.
  await ctx.store.put('materials', { ...material, deleted: true, markdown: null })
}

const defaultTitles = { document: 'Document', note: 'Note', image: 'Image', link: 'Link' } as const

export const materialAdd = defineCommand({
  id: 'topic.material.add',
  title: 'Add material',
  schema: z
    .object({
      topicId: entityId,
      kind: z.enum(materialKinds),
      title: z.string().trim().min(1).optional(),
      blobId: entityId.optional(),
      // Web links only: a javascript: or data: URL would run or embed content when opened.
      url: z.url({ protocol: /^https?$/ }).optional(),
      markdown: z.string().optional(),
      /** Chosen by the caller to make retries safe; generated otherwise. */
      materialId: newId.optional(),
    })
    .refine((p) => !['document', 'image'].includes(p.kind) || p.blobId !== undefined, {
      message: 'Documents and images need an uploaded blob',
      path: ['blobId'],
    })
    .refine((p) => p.kind !== 'link' || p.url !== undefined, {
      message: 'A link needs a url',
      path: ['url'],
    })
    .refine((p) => p.kind !== 'note' || p.markdown !== undefined, {
      message: 'A note needs its markdown',
      path: ['markdown'],
    }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'material', creates: 'materials' },
  long: true,
  blobs: ({ blobId }) => (blobId ? [blobId] : []),
  async execute({ topicId, kind, title, blobId, url, markdown, materialId: requested }, ctx) {
    const existing = requested ? await ctx.store.get('materials', requested) : undefined
    if (existing && !existing.deleted) return { materialId: existing.id }
    const topic = await requireTopic(ctx.store, topicId)
    const materialId = requested ?? ctx.ids.next()
    await ctx.store.put('materials', {
      id: materialId,
      deleted: false,
      topicId: await materialTopicId(ctx, topic),
      kind,
      title: title ?? (kind === 'link' && url ? url : defaultTitles[kind]),
      blobId: blobId ?? null,
      url: url ?? null,
      markdown: kind === 'note' ? (markdown ?? '') : null,
      ...(kind === 'note' && ctx.drafting ? { drafted: true as const } : {}),
      createdAt: ctx.clock.now(),
    })
    return { materialId }
  },
})

export const materialUpdate = defineCommand({
  id: 'topic.material.update',
  title: 'Edit note',
  schema: z.object({ materialId: entityId, markdown: z.string() }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rewriteNote' },
  async execute({ materialId, markdown }, ctx) {
    const material = await requireMaterial(ctx, materialId)
    if (material.kind !== 'note') throw new CommandError('failed', 'Only notes can be edited')
    if (material.markdown === markdown) return
    // The AI's rewrite stays its draft; the user's edit makes it theirs.
    const { drafted: _drafted, ...mine } = material
    await ctx.store.put('materials', {
      ...mine,
      markdown,
      ...(ctx.drafting ? { drafted: true as const } : {}),
    })
  },
})

export const materialRename = defineCommand({
  id: 'topic.material.rename',
  title: 'Rename material',
  schema: z.object({ materialId: entityId, title: z.string().trim().min(1) }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rename' },
  async execute({ materialId, title }, ctx) {
    const material = await requireMaterial(ctx, materialId)
    if (material.title === title) return
    await ctx.store.put('materials', { ...material, title })
  },
})

export const materialMove = defineCommand({
  id: 'topic.material.move',
  title: 'Move material to topic',
  schema: z.object({ materialId: entityId, topicId: entityId }),
  writes: true,
  ai: 'propose',
  async execute({ materialId, topicId }, ctx) {
    const material = await requireMaterial(ctx, materialId)
    const topic = await requireTopic(ctx.store, topicId)
    if (topic.rowIds.includes(material.topicId)) return
    await ctx.store.put('materials', { ...material, topicId: await materialTopicId(ctx, topic) })
  },
})

export const materialRemove = defineCommand({
  id: 'topic.material.remove',
  title: 'Remove material',
  schema: z.object({ materialId: entityId }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ materialId }, ctx) {
    const material = await unlessDeleted(ctx.store, 'materials', materialId)
    if (material) await removeMaterial(ctx, material)
  },
})

async function requireHighlight(ctx: CommandContext, id: string) {
  const highlight = await ctx.store.get('highlights', id)
  if (!highlight || highlight.deleted) throw new CommandError('notFound', `No highlight ${id}`)
  return highlight
}

export const highlightCreate = defineCommand({
  id: 'doc.highlight.create',
  title: 'Highlight',
  schema: z
    .object({
      materialId: entityId,
      page: z.number().int().min(1),
      range: z.object({ start: z.number().int().min(0), end: z.number().int().min(0) }),
      text: z.string().min(1),
      /** Chosen by the caller to make retries safe; generated otherwise. */
      highlightId: newId.optional(),
    })
    .refine((p) => p.range.end > p.range.start, { message: 'Empty selection', path: ['range'] }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'create', creates: 'highlights' },
  keys: 'H',
  // Only while reading a document: elsewhere H stays free (and typing an H selects nothing).
  keysScope: 'documentViewer',
  async execute({ materialId, page, range, text, highlightId: requested }, ctx) {
    const existing = requested ? await ctx.store.get('highlights', requested) : undefined
    if (existing && !existing.deleted) return { highlightId: existing.id }
    const material = await requireMaterial(ctx, materialId)
    if (material.kind !== 'document')
      throw new CommandError('failed', 'Only documents have highlights')
    const highlightId = requested ?? ctx.ids.next()
    await ctx.store.put('highlights', {
      id: highlightId,
      deleted: false,
      cardIds: existing?.cardIds ?? [],
      materialId,
      page,
      range,
      text,
      note: null,
      createdAt: ctx.clock.now(),
    })
    return { highlightId }
  },
})

export const highlightUpdate = defineCommand({
  id: 'doc.highlight.update',
  title: 'Edit highlight note',
  schema: z.object({ highlightId: entityId, note: z.string() }),
  writes: true,
  ai: 'propose',
  async execute({ highlightId, note }, ctx) {
    const highlight = await requireHighlight(ctx, highlightId)
    const next = note.trim() ? note : null
    if (next === highlight.note) return
    await ctx.store.put('highlights', { ...highlight, note: next })
  },
})

export const highlightDelete = defineCommand({
  id: 'doc.highlight.delete',
  title: 'Remove highlight',
  schema: z.object({ highlightId: entityId }),
  writes: true,
  ai: 'propose',
  async execute({ highlightId }, ctx) {
    const highlight = await unlessDeleted(ctx.store, 'highlights', highlightId)
    if (!highlight) return
    await deleteHighlight(ctx, highlight)
  },
})

export const docCardCreate = defineCommand({
  id: 'doc.card.create',
  title: 'Make card from selection',
  /** The selection becomes the first field; a highlight it was made from gets the card. */
  schema: z.object({
    materialId: entityId,
    text: z.string().trim().min(1),
    highlightId: entityId.optional(),
  }),
  writes: false,
  ai: 'never',
  async execute({ materialId, text, highlightId }, ctx) {
    if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
    const material = await ctx.store.get('materials', materialId)
    if (!material || material.deleted) {
      throw new CommandError('notFound', `No material ${materialId}`)
    }
    if (highlightId) {
      const highlight = await ctx.store.get('highlights', highlightId)
      if (!highlight || highlight.deleted || highlight.materialId !== materialId) {
        throw new CommandError('notFound', `No highlight ${highlightId} in ${materialId}`)
      }
    }
    ctx.services.ui.act({
      type: 'newCard.open',
      topicIds: [material.topicId],
      front: text,
      ...(highlightId ? { highlightId } : {}),
    })
  },
})
