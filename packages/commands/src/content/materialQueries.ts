import { z } from 'zod'
import { defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId, highlightCards, topicsIndex } from './lookup.ts'

const EXCERPT = 280

export const materialList = defineQuery({
  id: 'topic.material.list',
  title: 'Topic material',
  schema: z.object({ topicId: entityId }),
  async run({ topicId }, ctx) {
    const highlights = (await ctx.store.all('highlights')).filter((h) => !h.deleted)
    // Material in any of the topic's rows is its (`Topic.rowIds`).
    const rowIds = (await topicsIndex(ctx.store)).byId.get(topicId)?.rowIds ?? [topicId]
    return (await ctx.store.whereMany('materials', 'topicId', rowIds))
      .flat()
      .filter((m) => !m.deleted)
      .toSorted((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
      .map((m) => ({
        id: m.id,
        kind: m.kind,
        title: m.title,
        blobId: m.blobId,
        url: m.url,
        highlights: highlights.filter((h) => h.materialId === m.id).length,
        excerpt: m.markdown === null ? null : m.markdown.slice(0, EXCERPT),
        /** A note the AI wrote, until the user edits it. */
        drafted: m.drafted === true,
        createdAt: m.createdAt,
      }))
  },
})

export const materialGet = defineQuery({
  id: 'topic.material.get',
  title: 'Material content',
  schema: z.object({
    materialId: entityId,
    /** 1-based, inclusive. */
    pages: z.tuple([z.number().int().min(1), z.number().int().min(1)]).optional(),
    /** False: a document without its text (a screen showing the document itself). */
    text: z.boolean().optional(),
  }),
  async run({ materialId, pages, text: withText = true }, ctx) {
    const material = await ctx.store.get('materials', materialId)
    if (!material || material.deleted)
      throw new CommandError('notFound', `No material ${materialId}`)
    const base = { id: material.id, title: material.title, topicId: material.topicId }
    if (material.kind === 'note') {
      return {
        ...base,
        kind: 'note' as const,
        markdown: material.markdown ?? '',
        drafted: material.drafted === true,
      }
    }
    if (material.kind === 'link') return { ...base, kind: 'link' as const, url: material.url }
    const kind = material.kind
    if (material.kind === 'image' || !material.blobId || !ctx.services.documents || !withText) {
      return { ...base, kind, blobId: material.blobId }
    }
    const text = await ctx.services.documents.pages(material.blobId)
    const [from, to] = pages ?? [1, text.length]
    return {
      ...base,
      kind,
      blobId: material.blobId,
      pageCount: text.length,
      pages: text.slice(from - 1, to).map((pageText, i) => ({ page: from + i, text: pageText })),
    }
  },
  // An answer that read it names it among its sources.
  cites: (material) => ({ materialId: material.id, title: material.title }),
})

export const highlightList = defineQuery({
  id: 'doc.highlight.list',
  title: 'Highlights',
  schema: z.object({ materialId: entityId }),
  async run({ materialId }, ctx) {
    const highlights = (await ctx.store.where('highlights', 'materialId', materialId))
      .filter((h) => !h.deleted)
      .toSorted((a, b) => a.page - b.page || a.range.start - b.range.start)
    // The cards made from each, as the notes have it now (never stored on the highlight).
    const made = await highlightCards(ctx.store, highlights)
    return highlights.map(({ deleted: _deleted, materialId: _materialId, ...highlight }) => ({
      ...highlight,
      cardIds: made.get(highlight.id) ?? [],
    }))
  },
})
