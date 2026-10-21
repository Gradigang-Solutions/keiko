import {
  isBuried,
  isStatusTag,
  newPositions,
  normalizeTopicPath,
  type CardRow,
  type DeckRow,
  type JsonValue,
  type MaterialRow,
  type NoteRow,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  type ScheduleChangeRow,
  type TableName,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import { deckPath, entityId, liveDecks } from '../content/lookup.ts'
import { dueInDays } from '../content/queries.ts'
import { cardContents } from '../content/render.ts'
import {
  defineQuery,
  type ImpactDescription,
  type ImpactKind,
  type QueryContext,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { BROWSE_QUERY_MAX } from '../nav/commands.ts'
import { currentItems } from './commands.ts'
import { studyView } from '../review/queries.ts'

/** How many cards or notes an item lists; past it, a count (and Browse) says the rest. */
const LISTED = 200

/** What kind of change an item is: its command's `impact`. */
export type { ImpactKind } from '../define.ts'

/** A card as it is now, as far as an item changes it. */
export interface CardFacts {
  state: 'new' | 'learning' | 'review' | 'relearning'
  /** When it's due (ms); null for a new card. */
  due: number | null
  /** Study days from today to the day it's due (negative: overdue); null for a new card. */
  dueInDays: number | null
  /** Its deck's path. */
  deck: string
  suspended: boolean
  buried: boolean
  flag: CardRow['flag']
  /** For a reposition: its place among its deck's new cards (1: the next one); null if studied. */
  position?: number | null
}

/** One card an item changes: its question, as it is now, and what the item changes of it. */
export interface CardLine {
  cardId: string
  /** Its front (HTML, as Browse's Front column has it). */
  front: string
  now: CardFacts | null
  after: Partial<CardFacts>
}

/** One note an item retags: its question, the tags added and removed. */
export interface NoteLine {
  noteId: string
  front: string
  added: string[]
  removed: string[]
}

export interface ItemImpact {
  itemId: string
  commandId: string
  status: ProposalItem['status']
  kind: ImpactKind
  /** The table of the row it creates (a deck, a topic, a note), if it creates one. */
  creates: TableName | null
  /** The topic it's about: one it creates, writes the summary of or adds material to. */
  topic: string | null
  /** The cards it changes, those that lose the most first (at most 200 listed). */
  cards: { total: number; lines: CardLine[] }
  /**
   * A Browse query for the cards it changes: all of them, in its order, as far as a Browse query
   * holds (`BROWSE_QUERY_MAX`, about 540 cards); null when it changes none.
   */
  browse: string | null
  /** Cards the call names that it leaves as they are (a reset of cards already new). */
  unchanged: number
  /**
   * For a reposition: the cards it names (a query's, as it found them) and those of them already
   * studied, which keep their place. Its lines are its cards in their new order.
   */
  reposition: { matched: number; skipped: number } | null
  /** The notes it retags (at most 200 listed). */
  notes: { total: number; lines: NoteLine[] }
  /** A value it changes (a name, a setting): before (null: made by it) and after. */
  value: { before: JsonValue | null; after: JsonValue | null } | null
  /**
   * How many cards it recalculates the schedules of (its command's `reschedules`, as the items
   * before it leave the library); null for a change that never does, or a closed proposal.
   */
  rescheduled: number | null
  /** Material it adds: its kind, its title and the topic it goes to. */
  material: { kind: MaterialRow['kind']; title: string; topic: string } | null
  /**
   * The Markdown it writes (a topic's summary, a note), with what it replaces (null: nothing),
   * the topic it's in and the note's title.
   */
  text: { topic: string | null; title: string | null; before: string | null; after: string } | null
  /**
   * A note it creates or rewrites: its fields' values in order, before (null: a new note) and
   * after, as its dry run writes it (else as proposed).
   */
  note: { before: string[] | null; after: string[] } | null
  /** What its dry run writes, counted by table: what a change without its own wording says. */
  rows: Record<string, number>
  /** Why it doesn't apply as things stand (what it builds on left out, its card gone); else null. */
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

/** How an item's command describes it (`impact`): a change with its rows counted by default. */
const describe = (ctx: QueryContext, item: ProposalItem): ImpactDescription =>
  ctx.commands.find((command) => command.id === item.commandId)?.impact ?? { kind: 'change' }

/** The value a rename or a setting changes, from the row it writes. */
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

/** How much a card stands to lose by the change: what's listed first. */
function loss(kind: ImpactKind, line: CardLine): number {
  const now = line.now
  if (!now) return 0
  if (kind === 'reset') return now.due === null ? 0 : now.due
  if (kind === 'dueDate' && now.due !== null && line.after.due != null)
    return Math.abs(line.after.due - now.due)
  return 0
}

/**
 * A reposition's cards' places among their decks' new cards (1: the next one), now and as its dry
 * run leaves them: the positions (`newPositions`) of each deck's new cards the queue can take
 * (suspended ones aside), as written before and after.
 */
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

/**
 * A setting never changed yet has no row before: its value then is its default, as its command
 * reads it now (`value`).
 */
async function settledValue(
  ctx: QueryContext,
  item: ProposalItem,
  value: ItemImpact['value'],
): Promise<ItemImpact['value']> {
  const current = ctx.commands.find((command) => command.id === item.commandId)?.value
  if (!value || value.before !== null || !current) return value
  return { ...value, before: await current(ctx) }
}

/**
 * A merge's topics: the source's path as it was (applied, it's gone or moved) and the target's.
 */
async function mergedPaths(ctx: QueryContext, item: ProposalItem): Promise<ItemImpact['value']> {
  const { sourceId, targetId } = item.params as { sourceId: string; targetId: string }
  const source = item.preview.find((change) => change.table === 'topics' && change.id === sourceId)
  const before = (source?.before as { path: string } | null)?.path
  const target = await ctx.store.get('topics', targetId)
  return { before: before ?? null, after: target?.path ?? null }
}

const str = (value: unknown) => (typeof value === 'string' ? value : null)

/**
 * The Markdown an item writes: a summary (`topic.summary.update`, a new topic's), a note added or
 * rewritten. From its dry run, else (an edit clears it) from its params and the library.
 */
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

/** A note row's field values, in their order. */
const fieldValues = (row: unknown) =>
  Object.values((row as { fields?: Record<string, string> } | null)?.fields ?? {})

/** The note an item writes: its dry run's note before and after, else its params' fields. */
function noteOf(item: ProposalItem): ItemImpact['note'] {
  const change = item.preview.find((row) => row.table === 'notes')
  if (change?.after)
    return {
      before: change.before ? fieldValues(change.before) : null,
      after: fieldValues(change.after),
    }
  const fields = (item.params as { fields?: unknown } | null)?.fields
  return fields && typeof fields === 'object'
    ? { before: null, after: fieldValues({ fields }) }
    : null
}

/** `cid:` with as many of `ids` as a Browse query holds; null for none. */
function browseQuery(ids: readonly string[]): string | null {
  if (ids.length === 0) return null
  let query = 'cid:'
  for (const [i, id] of ids.entries()) {
    const next = `${query}${i > 0 ? ',' : ''}${id}`
    if (next.length > BROWSE_QUERY_MAX) break
    query = next
  }
  return query
}

/** The material an item adds, and the topic it goes to. */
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

/** A topic a deck's proposal fills: new or already there, the material it gets, its cards. */
export interface DeckTopic {
  path: string
  new: boolean
  /** The material the proposal adds to it. */
  material: { kind: MaterialRow['kind']; title: string }[]
  /** Whether the proposal writes its summary. */
  summary: boolean
  /** How many of the proposal's notes (included or not) it's a topic of. */
  notes: number
  /** How many cards those notes make. */
  cards: number
}

/** The cards a note an item creates makes, as its dry run wrote them. */
const cardsOf = (item: ProposalItem) =>
  item.preview.filter((change) => change.table === 'cards' && change.before === null).length

/**
 * A proposal that creates a deck, as the deck proposal panel shows it (09b): the deck's name, its
 * parent and colour (from the item's params, which an edit changes), the topics it fills, new
 * ones first, and what it adds, counted: its included notes' cards, its documents. Read from the
 * items as their review describes them. Null for a proposal that creates no deck.
 */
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
  const known = new Set(
    (await ctx.store.all('topics')).filter((topic) => !topic.deleted).map((topic) => topic.path),
  )
  const made = new Set(
    proposal.items
      .flatMap((item) => item.preview)
      .filter((change) => change.table === 'topics' && change.before === null && change.after)
      .map((change) => (change.after as TopicRow).path),
  )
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
    if (impact.kind === 'note' && impact.creates === 'notes') {
      if (included) cards += cardsOf(item)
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
    /** The deck's id, as applying makes it. */
    deckId: params.deckId ?? null,
    name: params.name ?? '',
    parent: params.parentId ? deckPath(byId, params.parentId) || null : null,
    color: params.color ?? null,
    /** The cards its included notes make. */
    cards,
    /** The documents its included changes add. */
    documents,
    topics: [...topics.values()].toSorted(
      (a, b) => Number(b.new) - Number(a.new) || a.path.localeCompare(b.path),
    ),
  }
}

/**
 * A fix that splits a card (`ai.card.fix`): its note rewritten and new notes beside it, the one
 * card they replace. Recognised by the task the proposal came from (`source.task`, kept on the
 * row); null for any other proposal.
 */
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

export const proposalImpactGet = defineQuery({
  id: 'proposal.impact.get',
  title: 'What a proposal changes',
  schema: z.object({ proposalId: entityId }),
  ai: 'never',
  /**
   * What each item of a proposal changes, in the user's terms: the cards and notes it touches as
   * they are now and as they'd be, a value's before and after, or what it writes counted. Read
   * from each item's dry run (the rows it would write) against the library as it is.
   */
  async run({ proposalId }, ctx) {
    const stored = await ctx.store.get('proposals', proposalId)
    if (!stored) throw new CommandError('notFound', `No proposal ${proposalId}`)
    // Each item's rows as its dry run writes them now (a pending proposal's).
    const proposal = { ...stored, items: await currentItems(ctx, stored) }
    // Every card an item names or writes, read once.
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

    const items: ItemImpact[] = []
    for (const item of proposal.items) {
      const description = describe(ctx, item)
      const { kind } = description
      const rows: Record<string, number> = {}
      for (const change of item.preview) rows[change.table] = (rows[change.table] ?? 0) + 1
      // What each card would be after, from the rows the item writes.
      const after = new Map<string, Partial<CardFacts>>()
      const set = (cardId: string, change: Partial<CardFacts>) =>
        after.set(cardId, { ...after.get(cardId), ...change })
      for (const change of item.preview) {
        if (change.table === 'scheduleChanges') {
          const row = change.after as ScheduleChangeRow | null
          if (!row) continue
          if (row.kind === 'forget') set(row.cardId, { state: 'new', due: null, dueInDays: null })
          else
            set(row.cardId, { state: 'review', due: row.due, dueInDays: dueInDays(view, row.due) })
        }
        if (change.table === 'cards' && change.before && change.after) {
          const was = change.before as CardRow
          const is = change.after as CardRow
          if (was.deckId !== is.deckId) set(is.id, { deck: deckPath(view.decks, is.deckId) })
          if (was.suspended !== is.suspended) set(is.id, { suspended: is.suspended })
          if (was.buriedUntil !== is.buriedUntil) set(is.id, { buried: isBuried(is, view.now) })
          if (was.flag !== is.flag) set(is.id, { flag: is.flag })
          if (JSON.stringify(was.order) !== JSON.stringify(is.order)) set(is.id, {})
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
      const created = description.creates === 'topics' ? str(value?.after ?? null) : null
      items.push({
        itemId: item.itemId,
        commandId: item.commandId,
        status: item.status,
        kind,
        creates: description.creates ?? null,
        topic: text?.topic ?? material?.topic ?? created,
        cards: { total: lines.length, lines: lines.slice(0, LISTED) },
        browse: browseQuery(lines.map((line) => line.cardId)),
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
        value,
        rescheduled: item.rescheduled?.cards ?? null,
        material,
        text,
        note: kind === 'note' ? noteOf(item) : null,
        rows,
        error: item.error,
      })
    }
    const cards = new Set(items.flatMap((item) => item.cards.lines.map((line) => line.cardId)))
    return {
      /** The proposal as stored: its source, its items' params and whether each is included. */
      proposal: stored,
      status: proposal.status,
      split: splitOf(proposal, items),
      /** A proposal that creates a deck, shown as one (09b); null otherwise. */
      deck: await deckOf(ctx, proposal, items, decks),
      /** The cards the proposal changes, each once (its notes' new cards aside). */
      cards: Math.max(cards.size, ...items.map((item) => item.cards.total)),
      items,
    }
  },
})
