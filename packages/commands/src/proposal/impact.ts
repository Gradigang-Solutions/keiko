import {
  isBuried,
  isStatusTag,
  mediaNamesIn,
  newPositions,
  normalizeTopicPath,
  queryTerm,
  type CardRow,
  type DeckRow,
  type JsonValue,
  type MaterialRow,
  type NoteRow,
  type NoteTypeRow,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  type Row,
  type ScheduleChangeRow,
  type TableName,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import { deckPath, entityId, liveDecks, liveTopics, noteTypeOf } from '../content/lookup.ts'
import { dueInDays } from '../content/cardQueries.ts'
import { cardContents } from '../content/render.ts'
import {
  defineQuery,
  type ImpactDescription,
  type ImpactKind,
  type QueryContext,
} from '../define.ts'
import type { NoteFile } from '../content/files.ts'
import { cardsAdded, deckSections } from './decks.ts'
import { CommandError } from '../errors.ts'
import { cardEdits } from './changed.ts'
import { currentItems } from './commands.ts'
import { mergedImpacts } from './merged.ts'
import { writtenFields, type WrittenField } from './writtenFields.ts'
import { studyView } from '../review/queries.ts'

/** Past it, a count (and Browse) says the rest. */
const LISTED = 200

interface CardFacts {
  state: 'new' | 'learning' | 'review' | 'relearning'
  due: number | null
  /** Negative: overdue. */
  dueInDays: number | null
  deck: string
  suspended: boolean
  buried: boolean
  flag: CardRow['flag']
  /** 1: the next one; null once studied. */
  position?: number | null
}

interface CardLine {
  cardId: string
  /** HTML, as Browse's Front column has it. */
  front: string
  now: CardFacts | null
  after: Partial<CardFacts>
}

interface NoteLine {
  noteId: string
  front: string
  added: string[]
  removed: string[]
}

/** @public Named in the declarations emitted for what returns it. */
export interface ItemImpact {
  itemId: string
  commandId: string
  status: ProposalItem['status']
  merged: string[]
  kind: ImpactKind
  creates: TableName | null
  topic: string | null
  cards: { total: number; lines: CardLine[] }
  /** `proposal:<id>/<itemId>`. */
  browse: string | null
  /** Cards the call names that it leaves as they are (a reset of cards already new). */
  unchanged: number
  /** Cards already studied keep their place. */
  reposition: { matched: number; skipped: number } | null
  notes: { total: number; lines: NoteLine[] }
  /** `before` null: made by it. */
  value: { before: JsonValue | null; after: JsonValue | null } | null
  /** Null for a change that never does, or a closed proposal. */
  rescheduled: number | null
  material: { kind: MaterialRow['kind']; title: string; topic: string } | null
  text: { topic: string | null; title: string | null; before: string | null; after: string } | null
  /** As its dry run writes it, else as proposed. */
  note: {
    before: string[] | null
    after: string[]
    fieldIds: string[]
    changed: { name: string; before: string; after: string }[]
    cardsRemoved: number
    files: Record<string, string>
    fields: WrittenField[]
  } | null
  images: { noteType: string; files: Record<string, string> } | null
  rows: Record<string, number>
  error: string | null
}

const facts = (card: CardRow, view: Awaited<ReturnType<typeof studyView>>): CardFacts => {
  const state = view.states.get(card.id) ?? null
  const due = state && state.state !== 'new' ? view.dueOf(card.id) : null
  return {
    state: state?.state ?? 'new',
    due,
    dueInDays: due === null ? null : dueInDays(view, due),
    deck: deckPath(view.decks, card.deckId),
    suspended: card.suspended,
    buried: isBuried(card, view.now),
    flag: card.flag,
  }
}

const describe = (ctx: QueryContext, item: ProposalItem): ImpactDescription =>
  ctx.commands.find((command) => command.id === item.commandId)?.impact ?? { kind: 'change' }

function valueOf(kind: ImpactKind, change: PreviewChange | undefined): ItemImpact['value'] {
  if (!change) return null
  const pick = (row: JsonValue | null): JsonValue | null => {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return null
    if (kind === 'setting' && 'value' in row) return row['value'] ?? null
    if (kind === 'setting' && 'settings' in row) return row['settings'] ?? null
    return (row['name'] ?? row['path'] ?? row['title'] ?? null) as JsonValue | null
  }
  return {
    before: pick(change.before as JsonValue | null),
    after: pick(change.after as JsonValue | null),
  }
}

function loss(kind: ImpactKind, line: CardLine): number {
  const now = line.now
  if (!now) return 0
  if (kind === 'reset') return now.due === null ? 0 : now.due
  if (kind === 'dueDate' && now.due !== null && line.after.due != null)
    return Math.abs(line.after.due - now.due)
  return 0
}

/** Suspended cards aside. */
async function queuePlaces(
  ctx: QueryContext,
  item: ProposalItem,
): Promise<Map<string, { now: number | null; after: number }>> {
  const written = new Map<string, CardRow>()
  for (const change of item.preview) {
    if (change.table === 'cards' && change.after) written.set(change.id, change.after as CardRow)
  }
  const places = new Map<string, { now: number | null; after: number }>()
  const deckIds = new Set([...written.values()].map((card) => card.deckId))
  for (const deckId of deckIds) {
    const cards = (await ctx.store.where('cards', 'deckId', deckId)).filter(
      (c) => !c.deleted && !c.suspended,
    )
    const schedules = await ctx.store.getMany(
      'schedules',
      cards.map((card) => card.id),
    )
    const fresh = cards.filter((_, i) => (schedules[i]?.state?.state ?? 'new') === 'new')
    const now = newPositions(fresh)
    const after = newPositions(fresh.map((card) => written.get(card.id) ?? card))
    for (const [id, place] of after) {
      if (written.has(id)) places.set(id, { now: now.get(id) ?? null, after: place })
    }
  }
  return places
}

/** A setting never changed yet has no row before: its value then is its default. */
async function settledValue(
  ctx: QueryContext,
  item: ProposalItem,
  value: ItemImpact['value'],
): Promise<ItemImpact['value']> {
  const current = ctx.commands.find((command) => command.id === item.commandId)?.value
  if (!value || value.before !== null || !current) return value
  return { ...value, before: await current(ctx) }
}

/** Applied, the source is gone or moved: its path as it was. */
async function mergedPaths(ctx: QueryContext, item: ProposalItem): Promise<ItemImpact['value']> {
  const { sourceId, targetId } = item.params as { sourceId: string; targetId: string }
  const source = item.preview.find((change) => change.table === 'topics' && change.id === sourceId)
  const before = (source?.before as { path: string } | null)?.path
  const target = await ctx.store.get('topics', targetId)
  return { before: before ?? null, after: target?.path ?? null }
}

const str = (value: unknown) => (typeof value === 'string' ? value : null)

/** From its dry run, else (an edit clears it) from its params and the library. */
async function textOf(ctx: QueryContext, item: ProposalItem, { kind, creates }: ImpactDescription) {
  const p = item.params as Record<string, unknown>
  if (kind === 'summary' || creates === 'topics') {
    const change = item.preview.filter((c) => c.table === 'topics').at(-1)
    const before = change?.before as TopicRow | null | undefined
    const after = change?.after as TopicRow | null | undefined
    const stored = str(p['topicId']) ? await ctx.store.get('topics', str(p['topicId'])!) : undefined
    const written = after?.summary ?? str(p['markdown']) ?? str(p['summary'])
    if (!written?.trim()) return null
    return {
      topic: after?.path ?? stored?.path ?? null,
      title: null,
      before: before ? before.summary : (stored?.summary ?? null),
      after: written,
    }
  }
  if (kind === 'material' || kind === 'rewriteNote') {
    const change = item.preview.find((c) => c.table === 'materials')
    const before = change?.before as MaterialRow | null | undefined
    const after = change?.after as MaterialRow | null | undefined
    const stored = str(p['materialId'])
      ? await ctx.store.get('materials', str(p['materialId'])!)
      : undefined
    const kindOfNote = after?.kind ?? str(p['kind']) ?? stored?.kind
    const written = after?.markdown ?? str(p['markdown'])
    if (kindOfNote !== 'note' || written === null) return null
    const topicId = after?.topicId ?? str(p['topicId']) ?? stored?.topicId
    const topic = topicId ? await ctx.store.get('topics', topicId) : undefined
    return {
      topic: topic?.path ?? null,
      title: after?.title ?? str(p['title']) ?? stored?.title ?? null,
      before: kind === 'rewriteNote' ? (before?.markdown ?? stored?.markdown ?? null) : null,
      after: written,
    }
  }
  return null
}

const fieldValues = (row: unknown) =>
  Object.values((row as { fields?: Record<string, string> } | null)?.fields ?? {})

async function noteOf(
  ctx: QueryContext,
  item: ProposalItem,
  proposed: ReadonlyMap<string, NoteTypeRow>,
  images: ReadonlyMap<string, string>,
): Promise<ItemImpact['note']> {
  const cardsRemoved = item.preview.filter(
    ({ table, before, after }) =>
      table === 'cards' &&
      before !== null &&
      (after === null || (after as unknown as CardRow).deleted),
  ).length
  const change = item.preview.find((row) => row.table === 'notes')
  if (change?.after) {
    const before = change.before as unknown as NoteRow | null
    const after = change.after as unknown as NoteRow
    const type = proposed.get(after.noteTypeId) ?? (await noteTypeOf(ctx.store, after.noteTypeId))
    return {
      before: before ? fieldValues(before) : null,
      after: fieldValues(after),
      fieldIds: Object.keys(after.fields),
      changed: before
        ? (type?.fields ?? []).flatMap(({ id, name }) => {
            const [was, is] = [before.fields[id] ?? '', after.fields[id] ?? '']
            return was === is ? [] : [{ name, before: was, after: is }]
          })
        : [],
      cardsRemoved,
      files: Object.fromEntries(
        [before, after]
          .flatMap((row) => fieldValues(row).flatMap((text) => [...mediaNamesIn(text)]))
          .flatMap((name) => (images.has(name) ? [[name, images.get(name)!]] : [])),
      ),
      fields: [],
    }
  }
  const { fields, files: sent = [] } = (item.params ?? {}) as {
    fields?: unknown
    files?: NoteFile[]
  }
  const files = Object.fromEntries(sent.map(({ name, hash }) => [name, hash]))
  return fields && typeof fields === 'object'
    ? {
        before: null,
        after: fieldValues({ fields }),
        fieldIds: Object.keys(fields),
        changed: [],
        cardsRemoved,
        files,
        fields: [],
      }
    : null
}

async function templateImagesOf(
  ctx: QueryContext,
  item: ProposalItem,
  proposed: ReadonlyMap<string, NoteTypeRow>,
): Promise<ItemImpact['images']> {
  if (!item.commandId.startsWith('noteType.')) return null
  const {
    noteTypeId,
    name,
    files = [],
  } = item.params as {
    noteTypeId?: string
    name?: string
    files?: NoteFile[]
  }
  if (files.length === 0) return null
  const type = noteTypeId
    ? (proposed.get(noteTypeId) ?? (await noteTypeOf(ctx.store, noteTypeId)))
    : undefined
  return {
    noteType: type?.name ?? name ?? '',
    files: Object.fromEntries(files.map((file) => [file.name, file.hash])),
  }
}

async function materialOf(ctx: QueryContext, item: ProposalItem): Promise<ItemImpact['material']> {
  const row = item.preview.find((change) => change.table === 'materials' && change.before === null)
    ?.after as MaterialRow | undefined
  if (!row) return null
  // A topic the same proposal makes isn't in the library yet: its row is in the dry run.
  const made = item.preview.find((change) => change.table === 'topics' && change.id === row.topicId)
  const topic =
    (await ctx.store.get('topics', row.topicId)) ?? (made?.after as { path: string } | undefined)
  return { kind: row.kind, title: row.title, topic: topic?.path ?? '' }
}

/** @public Named in the declarations emitted for what returns it. */
export interface DeckTopic {
  path: string
  new: boolean
  material: { kind: MaterialRow['kind']; title: string }[]
  summary: boolean
  notes: number
  cards: number
}

/** Parent and colour come from the item's params, which an edit changes. */
async function deckOf(
  ctx: QueryContext,
  proposal: ProposalRow,
  items: readonly ItemImpact[],
  decks: readonly DeckRow[],
) {
  const deck = items.find((item) => item.creates === 'decks')
  const row = proposal.items.find((item) => item.itemId === deck?.itemId)
  if (!deck || !row) return null
  const params = row.params as { name?: string; parentId?: string; color?: string; deckId?: string }
  const byId = new Map(decks.map((d) => [d.id, d]))
  // New: one the proposal's dry runs make (still so once it's applied), or not in the library.
  const known = new Set((await liveTopics(ctx.store)).map((topic) => topic.path))
  const made = new Set(
    proposal.items
      .flatMap((item) => item.preview)
      .filter((change) => change.table === 'topics' && change.before === null && change.after)
      .map((change) => (change.after as TopicRow).path),
  )
  const added = cardsAdded(proposal.items)
  const cardsOf = (item: ProposalItem) => added.get(item.itemId) ?? 0
  const topics = new Map<string, DeckTopic>()
  const topic = (path: string) => {
    const found = topics.get(path)
    if (found) return found
    const entry: DeckTopic = {
      path,
      new: made.has(path) || !known.has(path),
      material: [],
      summary: false,
      notes: 0,
      cards: 0,
    }
    topics.set(path, entry)
    return entry
  }
  let cards = 0
  let documents = 0
  for (const impact of items) {
    const item = proposal.items.find((i) => i.itemId === impact.itemId)!
    const included = item.status === 'accepted'
    if (impact.topic && impact.creates === 'topics') topic(impact.topic)
    if (impact.topic && impact.text && impact.kind !== 'rewriteNote' && impact.kind !== 'material')
      topic(impact.topic).summary = true
    if (impact.material?.topic) {
      topic(impact.material.topic).material.push({
        kind: impact.material.kind,
        title: impact.material.title,
      })
      if (included && impact.material.kind === 'document') documents++
    }
    if (impact.kind === 'note' && included) cards += cardsOf(item)
    if (impact.kind === 'note' && impact.creates === 'notes') {
      // The note as its dry run wrote it (tags normalised), else as proposed.
      const note = item.preview.find((change) => change.table === 'notes')?.after as
        NoteRow | undefined
      const p = item.params as { tags?: unknown }
      const tags = note?.tags ?? (Array.isArray(p.tags) ? (p.tags as string[]) : [])
      for (const tag of tags) {
        const path = normalizeTopicPath(tag)
        if (!path || isStatusTag(path)) continue
        topic(path).notes++
        topic(path).cards += cardsOf(item)
      }
    }
  }
  return {
    itemId: deck.itemId,
    deckId: params.deckId ?? null,
    name: params.name ?? '',
    parent: params.parentId ? deckPath(byId, params.parentId) || null : null,
    color: params.color ?? null,
    cards,
    documents,
    topics: [...topics.values()].toSorted(
      (a, b) => Number(b.new) - Number(a.new) || a.path.localeCompare(b.path),
    ),
  }
}

/** Recognised by the task the proposal came from (`source.task`). */
function splitOf(
  proposal: ProposalRow,
  items: readonly ItemImpact[],
): { noteId: string; rewrite: string; added: string[] } | null {
  if (proposal.source.task !== 'fix') return null
  const notes = items.filter((item) => item.kind === 'note')
  const rewrite = notes.find((item) => item.creates === null)
  const added = notes.filter((item) => item.creates === 'notes')
  const params = proposal.items.find((item) => item.itemId === rewrite?.itemId)?.params
  const noteId = (params as { noteId?: unknown } | undefined)?.noteId
  if (!rewrite || added.length === 0 || typeof noteId !== 'string') return null
  return { noteId, rewrite: rewrite.itemId, added: added.map((item) => item.itemId) }
}

const proposalImpactGet = defineQuery({
  id: 'proposal.impact.get',
  title: 'What a proposal changes',
  schema: z.object({ proposalId: entityId }),
  ai: 'never',
  async run({ proposalId }, ctx) {
    const stored = await ctx.store.get('proposals', proposalId)
    if (!stored) throw new CommandError('notFound', `No proposal ${proposalId}`)
    // Each item's rows as its dry run writes them now (a pending proposal's).
    const proposal = { ...stored, items: await currentItems(ctx, stored) }
    const touched = new Set<string>()
    for (const item of proposal.items) {
      for (const change of item.preview) {
        if (change.table === 'cards') touched.add(change.id)
        if (change.table === 'scheduleChanges')
          touched.add((change.after as ScheduleChangeRow | null)?.cardId ?? '')
      }
      const named = (item.params as { cardIds?: unknown } | null)?.cardIds
      if (Array.isArray(named)) for (const id of named) if (typeof id === 'string') touched.add(id)
    }
    touched.delete('')
    const view = await studyView(ctx, { cardIds: [...touched] })
    const decks = await liveDecks(ctx.store)
    const contentOf = cardContents(ctx.store, view.decks)
    const cardsById = new Map(
      (await ctx.store.getMany('cards', [...touched])).flatMap((card) =>
        card ? [[card.id, card]] : [],
      ),
    )

    const proposedTypes = new Map(
      proposal.items.flatMap((item) =>
        item.preview.flatMap((change) =>
          change.table === 'noteTypes' && change.after
            ? [[change.id, change.after as unknown as NoteTypeRow] as const]
            : [],
        ),
      ),
    )
    const proposedImages = new Map(
      proposal.items.flatMap((item) =>
        item.preview.flatMap(({ table, after }) => {
          const media = table === 'media' ? (after as unknown as Row<'media'> | null) : null
          return media ? [[media.name, media.blobId] as const] : []
        }),
      ),
    )
    const items: ItemImpact[] = []
    for (const item of proposal.items) {
      const description = describe(ctx, item)
      const { kind } = description
      const rows: Record<string, number> = {}
      for (const change of item.preview) rows[change.table] = (rows[change.table] ?? 0) + 1
      const after = new Map<string, Partial<CardFacts>>()
      const set = (cardId: string, change: Partial<CardFacts>) =>
        after.set(cardId, { ...after.get(cardId), ...change })
      for (const edit of cardEdits(item.preview)) {
        if (edit.kind === 'schedule') {
          const row = edit.row
          if (row.kind === 'forget') set(row.cardId, { state: 'new', due: null, dueInDays: null })
          else
            set(row.cardId, { state: 'review', due: row.due, dueInDays: dueInDays(view, row.due) })
          continue
        }
        const { is } = edit
        set(is.id, {})
        for (const field of edit.changed) {
          if (field === 'deckId') set(is.id, { deck: deckPath(view.decks, is.deckId) })
          if (field === 'suspended') set(is.id, { suspended: is.suspended })
          if (field === 'buriedUntil') set(is.id, { buried: isBuried(is, view.now) })
          if (field === 'flag') set(is.id, { flag: is.flag })
        }
      }
      const named = (item.params as { cardIds?: unknown } | null)?.cardIds
      const order = new Map(Array.isArray(named) ? named.map((id, i) => [id as string, i]) : [])
      const positions = kind === 'reposition' ? await queuePlaces(ctx, item) : null
      const lines: CardLine[] = []
      for (const [cardId, change] of after) {
        const card = cardsById.get(cardId)
        const now = card && !card.deleted ? facts(card, view) : null
        const place = positions?.get(cardId)
        lines.push({
          cardId,
          front: '',
          now: now && place ? { ...now, position: place.now } : now,
          after: place ? { ...change, position: place.after } : change,
        })
      }
      // A reposition's cards in their new order; others those that lose the most first, by deck,
      // then in the AI's order.
      lines.sort((a, b) =>
        kind === 'reposition'
          ? (order.get(a.cardId) ?? 0) - (order.get(b.cardId) ?? 0)
          : loss(kind, b) - loss(kind, a) ||
            (a.now?.deck ?? '').localeCompare(b.now?.deck ?? '') ||
            (order.get(a.cardId) ?? 0) - (order.get(b.cardId) ?? 0),
      )
      // Only the cards listed are rendered: a bulk change's thousands aren't.
      for (const line of lines.slice(0, LISTED)) {
        const card = cardsById.get(line.cardId)
        if (card) line.front = (await contentOf(card)).front
      }
      // A merge retags the source's notes, a topic's rename its notes: listed as a retag's are.
      const retags = kind === 'retag' || kind === 'merge' || kind === 'rename'
      const notes: NoteLine[] = []
      if (retags) {
        for (const change of item.preview) {
          if (change.table !== 'notes' || !change.before || !change.after) continue
          const was = (change.before as NoteRow).tags
          const is = (change.after as NoteRow).tags
          const card = (await ctx.store.where('cards', 'noteId', change.id)).find((c) => !c.deleted)
          notes.push({
            noteId: change.id,
            front: card ? (await contentOf(card)).front : '',
            added: is.filter((tag) => !was.includes(tag)),
            removed: was.filter((tag) => !is.includes(tag)),
          })
          if (notes.length >= LISTED) break
        }
      }
      const retagged = retags ? item.preview.filter((c) => c.table === 'notes').length : 0
      const valueRow =
        kind === 'setting'
          ? item.preview.find((change) => ['settings', 'decks', 'presets'].includes(change.table))
          : kind === 'rename'
            ? item.preview[0]
            : // A topic made with its parents writes them first: it's the last.
              kind === 'create'
              ? item.preview.at(-1)
              : undefined
      const text = await textOf(ctx, item, description)
      const material = kind === 'material' ? await materialOf(ctx, item) : null
      const value =
        kind === 'merge'
          ? await mergedPaths(ctx, item)
          : await settledValue(ctx, item, valueOf(kind, valueRow))
      const proposedDeck =
        description.creates === 'decks' && !value
          ? str((item.params as { name?: unknown }).name)
          : null
      const created = description.creates === 'topics' ? str(value?.after ?? null) : null
      items.push({
        itemId: item.itemId,
        commandId: item.commandId,
        status: item.status,
        merged: [],
        kind,
        creates: description.creates ?? null,
        topic: text?.topic ?? material?.topic ?? created,
        cards: { total: lines.length, lines: lines.slice(0, LISTED) },
        browse: lines.length > 0 ? queryTerm('proposal', `${proposal.id}/${item.itemId}`) : null,
        unchanged: Array.isArray(named) ? Math.max(0, named.length - lines.length) : 0,
        reposition:
          kind === 'reposition' && Array.isArray(named)
            ? {
                matched: named.length,
                skipped: named.filter(
                  (id) => (view.states.get(id as string)?.state ?? 'new') !== 'new',
                ).length,
              }
            : null,
        notes: { total: retagged, lines: notes },
        value: proposedDeck ? { before: null, after: proposedDeck } : value,
        rescheduled: item.rescheduled?.cards ?? null,
        material,
        text,
        note: kind === 'note' ? await noteOf(ctx, item, proposedTypes, proposedImages) : null,
        rows,
        images: await templateImagesOf(ctx, item, proposedTypes),
        error: item.error,
      })
    }
    const cards = new Set(items.flatMap((item) => item.cards.lines.map((line) => line.cardId)))
    const split = splitOf(proposal, items)
    const fieldsOf = await writtenFields(ctx, proposal.items)
    const shown = mergedImpacts(proposal.items, items, proposal.status === 'pending').map((item) =>
      item.note
        ? { ...item, note: { ...item.note, fields: fieldsOf([item.itemId, ...item.merged]) } }
        : item,
    )
    const listed = new Set(shown.map((item) => item.itemId))
    const decksShown = split ? [] : await deckSections(ctx, proposal, items, decks)
    return {
      proposal: stored,
      status: proposal.status,
      split,
      decks: decksShown.map((deck) => ({
        ...deck,
        corrected: deck.corrected.filter((id) => listed.has(id)),
      })),
      deck: await deckOf(ctx, proposal, items, decks),
      cards: Math.max(cards.size, ...items.map((item) => item.cards.total)),
      items: shown,
    }
  },
})

export const queries = [proposalImpactGet] as const
