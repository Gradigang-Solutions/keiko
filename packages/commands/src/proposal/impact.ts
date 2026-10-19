import {
  isStatusTag,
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
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import { deckPath, entityId, liveDecks } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { queueKey } from '../content/search.ts'
import { defineQuery, type QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { studyView } from '../review/queries.ts'
import { reschedulingSettings, settingKeys, type SettingKey } from '../settings/catalog.ts'

/** How many cards or notes an item lists; past it, a count (and Browse) says the rest. */
const LISTED = 200

/** What kind of change an item is, by what its dry run writes. */
export type ImpactKind =
  | 'note'
  | 'reset'
  | 'dueDate'
  | 'move'
  | 'suspend'
  | 'unsuspend'
  | 'bury'
  | 'flag'
  | 'reposition'
  | 'retag'
  | 'create'
  | 'material'
  | 'rename'
  | 'merge'
  | 'summary'
  | 'rewriteNote'
  | 'setting'
  | 'change'

/** A card as it is now, as far as an item changes it. */
export interface CardFacts {
  state: 'new' | 'learning' | 'review' | 'relearning'
  /** When it's due (ms); null for a new card. */
  due: number | null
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
  /** The cards it changes, those that lose the most first (at most 200 listed). */
  cards: { total: number; lines: CardLine[] }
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
  /** For a setting: how many cards it reschedules. */
  rescheduled: number | null
  /** Material it adds: its kind, its title and the topic it goes to. */
  material: { kind: MaterialRow['kind']; title: string; topic: string } | null
  /**
   * The Markdown it writes (a topic's summary, a note), with what it replaces (null: nothing),
   * the topic it's in and the note's title.
   */
  text: { topic: string | null; title: string | null; before: string | null; after: string } | null
  /** What its dry run writes, counted by table: what a change without its own wording says. */
  rows: Record<string, number>
}

const facts = (card: CardRow, view: Awaited<ReturnType<typeof studyView>>): CardFacts => {
  const state = view.states.get(card.id) ?? null
  return {
    state: state?.state ?? 'new',
    due: state && state.state !== 'new' ? view.dueOf(card.id) : null,
    deck: deckPath(view.decks, card.deckId),
    suspended: card.suspended,
    buried: card.buriedUntil !== null && card.buriedUntil > view.now,
    flag: card.flag,
  }
}

const kindByCommand: Record<string, ImpactKind> = {
  'note.create': 'note',
  'note.update': 'note',
  'card.forget': 'reset',
  'card.dueDate.set': 'dueDate',
  'card.move': 'move',
  'card.deck.set': 'move',
  'card.suspend': 'suspend',
  'card.unsuspend': 'unsuspend',
  'card.bury': 'bury',
  'card.flag': 'flag',
  'card.reposition': 'reposition',
  'topic.merge': 'merge',
  'topic.summary.update': 'summary',
  'topic.material.update': 'rewriteNote',
}

/** An item's kind: by its command, else by what it writes (a tag change, a rename, a setting). */
function kindOf(item: ProposalItem): ImpactKind {
  const known = kindByCommand[item.commandId]
  if (known) return known
  if (item.preview.some((change) => change.table === 'materials' && change.before === null))
    return 'material'
  const tables = new Set(item.preview.map((change) => change.table))
  if (item.commandId.startsWith('settings.') || item.commandId.startsWith('preset.'))
    return 'setting'
  if (item.commandId === 'deck.settings.update' || item.commandId === 'deck.preset.set')
    return 'setting'
  const notes = item.preview.filter((change) => change.table === 'notes')
  if (
    notes.length > 0 &&
    notes.every((change) => {
      const before = change.before as NoteRow | null
      const after = change.after as NoteRow | null
      return before && after && JSON.stringify(before.fields) === JSON.stringify(after.fields)
    })
  )
    return 'retag'
  const main = item.preview[0]
  if (main && main.before === null && !tables.has('cards')) return 'create'
  if (item.commandId.endsWith('.rename')) return 'rename'
  return 'change'
}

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

/** Cards' places in queue order (1: the next one), by id. */
const queueRanks = (cards: readonly CardRow[]) =>
  new Map(
    cards
      .toSorted((a, b) => (queueKey(a) < queueKey(b) ? -1 : 1))
      .map((card, i) => [card.id, i + 1]),
  )

/**
 * A reposition's cards' places among their decks' new cards (1: the next one), now and as its dry
 * run leaves them: each deck's new cards in queue order, as written before and after.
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
    const cards = (await ctx.store.where('cards', 'deckId', deckId)).filter((c) => !c.deleted)
    const schedules = await ctx.store.getMany(
      'schedules',
      cards.map((card) => card.id),
    )
    const fresh = cards.filter((_, i) => (schedules[i]?.state?.state ?? 'new') === 'new')
    const now = queueRanks(fresh)
    const after = queueRanks(fresh.map((card) => written.get(card.id) ?? card))
    for (const [id, place] of after) {
      if (written.has(id)) places.set(id, { now: now.get(id) ?? null, after: place })
    }
  }
  return places
}

/** A setting never changed yet has no row before: its value then is its default, as it shows. */
async function settledValue(
  ctx: QueryContext,
  item: ProposalItem,
  value: ItemImpact['value'],
): Promise<ItemImpact['value']> {
  const key = /^settings\.(.+)\.set$/.exec(item.commandId)?.[1]
  if (!value || value.before !== null || !key || !(settingKeys as readonly string[]).includes(key))
    return value
  return { ...value, before: (await ctx.settings.get(key as SettingKey)) as JsonValue }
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
async function textOf(ctx: QueryContext, item: ProposalItem, kind: ImpactKind) {
  const p = item.params as Record<string, unknown>
  if (kind === 'summary' || item.commandId === 'topic.create') {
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

/** Whether a setting change reschedules cards (most settings don't). */
const reschedules = (commandId: string) =>
  reschedulingSettings.has(commandId) ||
  commandId === 'deck.settings.update' ||
  commandId === 'deck.settings.reset'

/** The cards in a deck and the decks under it, or using a preset, or everywhere: a setting's reach. */
async function cardsRescheduled(ctx: QueryContext, item: ProposalItem, decks: DeckRow[]) {
  const params = (item.params ?? {}) as Record<string, unknown>
  let scope: string[]
  if (typeof params['deckId'] === 'string') {
    const path = deckPath(new Map(decks.map((deck) => [deck.id, deck])), params['deckId'])
    const byId = new Map(decks.map((deck) => [deck.id, deck]))
    scope = decks
      .filter((deck) => {
        const own = deckPath(byId, deck.id)
        return own === path || own.startsWith(`${path}::`)
      })
      .map((deck) => deck.id)
  } else if (typeof params['presetId'] === 'string')
    scope = decks.filter((deck) => deck.presetId === params['presetId']).map((deck) => deck.id)
  else return (await ctx.store.all('cards')).filter((card) => !card.deleted).length
  let count = 0
  for (const deckId of scope)
    count += (await ctx.store.where('cards', 'deckId', deckId)).filter(
      (card) => !card.deleted,
    ).length
  return count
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
}

/**
 * A proposal that creates a deck, as the deck proposal panel shows it (09b): the deck's name, its
 * parent and colour (from the item's params, which an edit changes), and the topics it fills,
 * new ones first. Null for a proposal that creates no deck.
 */
async function deckOf(ctx: QueryContext, proposal: ProposalRow, decks: readonly DeckRow[]) {
  const item = proposal.items.find((i) => i.commandId === 'deck.create')
  if (!item) return null
  const params = item.params as { name?: string; parentId?: string; color?: string }
  const byId = new Map(decks.map((deck) => [deck.id, deck]))
  // Topics by id: the library's, and those the proposal makes (in its dry runs).
  const live = (await ctx.store.all('topics')).filter((topic) => !topic.deleted)
  const known = new Set(live.map((topic) => topic.path))
  const pathOf = new Map(live.map((topic) => [topic.id, topic.path]))
  // New: one the proposal's dry runs make (still so once it's applied), or not in the library.
  const made = new Set<string>()
  for (const change of proposal.items.flatMap((i) => i.preview)) {
    if (change.table !== 'topics' || !change.after) continue
    const { path } = change.after as TopicRow
    pathOf.set(change.id, path)
    if (change.before === null) made.add(path)
  }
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
    }
    topics.set(path, entry)
    return entry
  }
  for (const i of proposal.items) {
    const p = i.params as Record<string, unknown>
    switch (i.commandId) {
      case 'topic.create': {
        const path = typeof p['path'] === 'string' ? normalizeTopicPath(p['path']) : null
        if (!path) break
        const entry = topic(path)
        if (typeof p['summary'] === 'string' && p['summary'].trim()) entry.summary = true
        break
      }
      case 'topic.summary.update': {
        const path = pathOf.get(String(p['topicId']))
        if (path) topic(path).summary = true
        break
      }
      case 'topic.material.add': {
        const path = pathOf.get(String(p['topicId']))
        const row = i.preview.find((change) => change.table === 'materials')?.after as
          MaterialRow | undefined
        const kind = (p['kind'] as MaterialRow['kind'] | undefined) ?? row?.kind
        if (path && kind)
          topic(path).material.push({
            kind,
            title: (typeof p['title'] === 'string' ? p['title'] : null) ?? row?.title ?? '',
          })
        break
      }
      case 'note.create': {
        // The note as its dry run wrote it (tags normalised), else as proposed (an edit clears it).
        const row = i.preview.find((change) => change.table === 'notes')?.after as
          NoteRow | undefined
        const tags = row?.tags ?? (Array.isArray(p['tags']) ? (p['tags'] as string[]) : [])
        for (const tag of tags) {
          const path = normalizeTopicPath(tag)
          if (path && !isStatusTag(path)) topic(path).notes++
        }
        break
      }
    }
  }
  return {
    itemId: item.itemId,
    name: params.name ?? '',
    parent: params.parentId ? deckPath(byId, params.parentId) || null : null,
    color: params.color ?? null,
    topics: [...topics.values()].toSorted(
      (a, b) => Number(b.new) - Number(a.new) || a.path.localeCompare(b.path),
    ),
  }
}

/**
 * A fix that splits a card (`ai.card.fix`): its note rewritten and new notes beside it, the one
 * card they replace. Recognised by the chat the proposal came from; null for any other proposal.
 */
async function splitOf(
  ctx: QueryContext,
  proposal: ProposalRow,
): Promise<{ noteId: string; rewrite: string; added: string[] } | null> {
  const chatId = proposal.source.chatId
  const chat = chatId ? await ctx.services.chats?.chat(chatId) : null
  if (chat?.task !== 'fix') return null
  const rewrite = proposal.items.find((item) => item.commandId === 'note.update')
  const added = proposal.items.filter((item) => item.commandId === 'note.create')
  const noteId = (rewrite?.params as { noteId?: unknown } | undefined)?.noteId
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
    const proposal = await ctx.store.get('proposals', proposalId)
    if (!proposal) throw new CommandError('notFound', `No proposal ${proposalId}`)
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
      const kind = kindOf(item)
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
          if (row.kind === 'forget') set(row.cardId, { state: 'new', due: null })
          else set(row.cardId, { state: 'review', due: row.due })
        }
        if (change.table === 'cards' && change.before && change.after) {
          const was = change.before as CardRow
          const is = change.after as CardRow
          if (was.deckId !== is.deckId) set(is.id, { deck: deckPath(view.decks, is.deckId) })
          if (was.suspended !== is.suspended) set(is.id, { suspended: is.suspended })
          if (was.buriedUntil !== is.buriedUntil)
            set(is.id, { buried: is.buriedUntil !== null && is.buriedUntil > view.now })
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
      // A merge retags the source's notes: listed as a retag's are.
      const retags = kind === 'retag' || kind === 'merge'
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
      items.push({
        itemId: item.itemId,
        commandId: item.commandId,
        status: item.status,
        kind,
        cards: { total: lines.length, lines: lines.slice(0, LISTED) },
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
        value:
          kind === 'merge'
            ? await mergedPaths(ctx, item)
            : await settledValue(ctx, item, valueOf(kind, valueRow)),
        rescheduled: reschedules(item.commandId) ? await cardsRescheduled(ctx, item, decks) : null,
        material: kind === 'material' ? await materialOf(ctx, item) : null,
        text: await textOf(ctx, item, kind),
        rows,
      })
    }
    const cards = new Set(items.flatMap((item) => item.cards.lines.map((line) => line.cardId)))
    return {
      status: proposal.status,
      split: await splitOf(ctx, proposal),
      /** A proposal that creates a deck, shown as one (09b); null otherwise. */
      deck: await deckOf(ctx, proposal, decks),
      /** The cards the proposal changes, each once (its notes' new cards aside). */
      cards: Math.max(cards.size, ...items.map((item) => item.cards.total)),
      items,
    }
  },
})
