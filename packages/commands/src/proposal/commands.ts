import {
  sameJson,
  redirectIds,
  returnedIdRedirects,
  type CardRow,
  type DeckRow,
  type IdGenerator,
  type JsonValue,
  type PresetRow,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  type ReadTables,
  type TableName,
  utf8Length,
} from '@keiko/core'
import { z } from 'zod'
import { LIST_TEXT, readable } from '../ai/views.ts'
import { entityId, liveDecks } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import {
  defineCommand,
  defineQuery,
  type CommandContext,
  type CommandStore,
  type DraftItem,
  type QueryContext,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { asksPage, asPage, compareIds, pageOf, pageParams, type PageOrder } from '../paging.ts'
import { validateParams } from '../validate.ts'

/** A proposal's item as it reads now: its rows those its dry run writes, and whether it applies. */
export type CurrentItem = ProposalItem & Pick<DraftItem, 'error' | 'rescheduled'>

/**
 * A proposal's items as they'd apply now: a pending proposal's dry-run on the library as it is
 * (after an edit, an item left out or withdrawn, a card changed since), a closed one's as they
 * were proposed.
 */
export async function currentItems(
  ctx: QueryContext,
  proposal: ProposalRow,
): Promise<CurrentItem[]> {
  if (proposal.status !== 'pending')
    return proposal.items.map((item) => ({ ...item, error: null, rescheduled: null }))
  const drafts = await ctx.dryRun(proposal)
  // The dry run reads through its own transaction: the tables it writes are read here too, so an
  // interface reading this again when they change does.
  const tables = new Set(drafts.flatMap((draft) => draft.changes.map((change) => change.table)))
  for (const table of tables) await ctx.store.getMany(table as TableName, [])
  return proposal.items.map((item, i) => {
    const { changes, error, rescheduled } = drafts[i]!
    return { ...item, preview: changes, error, rescheduled }
  })
}

/** Cards a proposal's item names, as the AI reads them: a few, or a page. */
export interface ItemCards {
  itemId: string
  total: number
  /** A card the item names, or a note (a retag's): its first card's question. */
  cards: (({ cardId: string } | { noteId: string }) & { front: string })[]
  nextCursor: string | null
}

async function requireProposal(
  ctx: CommandContext,
  proposalId: string,
  pending = true,
): Promise<ProposalRow> {
  const proposal = await ctx.store.get('proposals', proposalId)
  if (!proposal) throw new CommandError('notFound', `No proposal ${proposalId}`)
  if (pending && proposal.status !== 'pending') {
    throw new CommandError('failed', `Proposal ${proposalId} is already ${proposal.status}`)
  }
  return proposal
}

function requireItem(proposal: ProposalRow, itemId: string) {
  const item = proposal.items.find((i) => i.itemId === itemId)
  if (!item) throw new CommandError('notFound', `No item ${itemId} in proposal ${proposal.id}`)
  return item
}

export interface ProposedChange {
  proposalId?: string | undefined
  /** When `proposalId` has closed, start a new proposal instead of refusing. */
  startIfClosed?: boolean
  source: ProposalRow['source']
  commandId: string
  params: JsonValue
  /** The rows the change would write, as a dry run of it found them. */
  preview: PreviewChange[]
  /** The ids it makes, for later changes to name (`ProposalItem.makes`). */
  makes: string[]
  requestId?: string | undefined
}

/**
 * The most a proposal holds, as the JSON its row syncs as: one row can't be split, and a sync
 * request takes 32 MB, so this leaves room. About 37,000 cards of a bulk change (each card's row
 * before and after), as many changes as fit.
 */
export const MAX_PROPOSAL_BYTES = 24 * 1024 * 1024

/**
 * Stores a change the AI or MCP asked for, as an item of a pending proposal (a new one unless
 * `proposalId` names one). The bus calls it in place of the command's `execute`, inside that
 * command's own run: the AI only ever calls regular commands.
 */
export async function writeProposal(
  store: CommandStore,
  ids: IdGenerator,
  now: number,
  change: ProposedChange,
) {
  // A retried call (same request id) returns what it proposed the first time, while that proposal
  // is pending: an id seen in one the user has closed is a new call that reuses it.
  if (change.requestId) {
    for (const proposal of await store.all('proposals')) {
      if (proposal.status !== 'pending') continue
      const item = proposal.items.find((i) => i.requestId === change.requestId)
      if (item) return { proposalId: proposal.id, itemId: item.itemId }
    }
  }
  const found = change.proposalId ? await store.get('proposals', change.proposalId) : undefined
  if (change.proposalId && found?.status !== 'pending' && !(found && change.startIfClosed)) {
    throw new CommandError('failed', `No pending proposal ${change.proposalId}`)
  }
  let proposal: ProposalRow
  if (found?.status === 'pending') proposal = found
  else {
    proposal = {
      id: ids.next(),
      status: 'pending',
      source: change.source,
      items: [],
      createdAt: now,
      closedAt: null,
    }
  }
  const itemId = ids.next()
  const row: ProposalRow = {
    ...proposal,
    items: [
      ...proposal.items,
      {
        itemId,
        ...(change.requestId ? { requestId: change.requestId } : {}),
        commandId: change.commandId,
        params: change.params,
        status: 'accepted',
        preview: change.preview,
        makes: change.makes,
      },
    ],
  }
  const bytes = utf8Length(JSON.stringify(row))
  if (bytes > MAX_PROPOSAL_BYTES) {
    const mb = (n: number) => `${Math.ceil(n / (1024 * 1024))} MB`
    throw new CommandError(
      'failed',
      `This change would make the proposal ${mb(bytes)}, past the ${mb(MAX_PROPOSAL_BYTES)} one can hold (it syncs as one row). Narrow the query, or split the change${change.proposalId ? ' and start a new proposal' : ''}.`,
    )
  }
  await store.put('proposals', row)
  return { proposalId: proposal.id, itemId }
}

/** Writes a proposal's item `itemId` changed. */
const withItem = (
  ctx: CommandContext,
  proposal: ProposalRow,
  itemId: string,
  change: (item: ProposalRow['items'][number]) => ProposalRow['items'][number],
) =>
  ctx.store.put('proposals', {
    ...proposal,
    items: proposal.items.map((item) => (item.itemId === itemId ? change(item) : item)),
  })

/** The ids an item makes: as recorded, or (an item proposed before) its dry run's new rows. */
const makesOf = (item: ProposalItem): readonly string[] =>
  item.makes ?? item.preview.filter((change) => change.before === null).map((change) => change.id)

/** Whether plain JSON names one of `ids`: as a whole value, never as part of a text. */
function names(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === 'string') return ids.has(value)
  if (Array.isArray(value)) return value.some((entry) => names(entry, ids))
  if (value && typeof value === 'object') return Object.values(value).some((v) => names(v, ids))
  return false
}

/**
 * The items that build on `itemId`, directly or through another (a card in a deck it creates):
 * later items whose params name an id it, or one of them, makes. In order.
 */
export function dependentsOf(proposal: ProposalRow, itemId: string): ProposalItem[] {
  const at = proposal.items.findIndex((item) => item.itemId === itemId)
  if (at < 0) return []
  const made = new Set(makesOf(proposal.items[at]!))
  const found: ProposalItem[] = []
  for (const later of proposal.items.slice(at + 1)) {
    if (made.size === 0 || !names(later.params, made)) continue
    found.push(later)
    for (const id of makesOf(later)) made.add(id)
  }
  return found
}

/** The items `itemId` builds on, directly or through another: the earlier items it needs. */
export function requirementsOf(proposal: ProposalRow, itemId: string): ProposalItem[] {
  const at = proposal.items.findIndex((item) => item.itemId === itemId)
  if (at < 0) return []
  const needs = [proposal.items[at]!]
  const found: ProposalItem[] = []
  for (const earlier of proposal.items.slice(0, at).toReversed()) {
    const made = new Set(makesOf(earlier))
    if (made.size === 0 || !needs.some((item) => names(item.params, made))) continue
    found.unshift(earlier)
    needs.push(earlier)
  }
  return found
}

function itemStatusCommand(status: 'accepted' | 'rejected') {
  return async (
    { proposalId, itemId }: { proposalId: string; itemId: string },
    ctx: CommandContext,
  ) => {
    // A repeat changes nothing, even once the proposal is applied or discarded.
    const item = requireItem(await requireProposal(ctx, proposalId, false), itemId)
    if (item.status === status) return
    const proposal = await requireProposal(ctx, proposalId)
    // Left out, what builds on it goes with it; included, what it builds on comes back with it:
    // the included items always apply together.
    const linked =
      status === 'rejected' ? dependentsOf(proposal, itemId) : requirementsOf(proposal, itemId)
    const changed = new Set([itemId, ...linked.map((other) => other.itemId)])
    await ctx.store.put('proposals', {
      ...proposal,
      items: proposal.items.map((other) =>
        changed.has(other.itemId) ? { ...other, status } : other,
      ),
    })
  }
}

/** An item's params with an edit's fields replaced. */
function editedParams(params: JsonValue, patch: Record<string, JsonValue>): JsonValue {
  return { ...(params as Record<string, JsonValue>), ...patch }
}

const itemRef = z.object({ proposalId: entityId, itemId: entityId })

export const proposalItemAccept = defineCommand({
  id: 'proposal.item.accept',
  title: 'Include change',
  schema: itemRef,
  writes: true,
  undo: false,
  ai: 'never',
  execute: itemStatusCommand('accepted'),
})

export const proposalItemReject = defineCommand({
  id: 'proposal.item.reject',
  title: 'Exclude change',
  schema: itemRef,
  writes: true,
  undo: false,
  ai: 'never',
  execute: itemStatusCommand('rejected'),
})

export const proposalItemUpdate = defineCommand({
  id: 'proposal.item.update',
  title: 'Edit proposed change',
  schema: itemRef.extend({ patch: z.record(z.string(), z.json()) }),
  writes: true,
  undo: false,
  ai: 'never',
  // The edited params' blobs, checked like a direct call's.
  async blobs({ proposalId, itemId, patch }, read) {
    const item = (await read.store.get('proposals', proposalId))?.items.find(
      (i) => i.itemId === itemId,
    )
    const command = item && read.commands.get(item.commandId)
    if (!item || !command?.blobs) return []
    const params = editedParams(item.params, patch)
    try {
      return await command.blobs(validateParams(command, params), read)
    } catch (error) {
      if (error instanceof CommandError) return [] // Invalid params: execute says why.
      throw error
    }
  },
  async execute({ proposalId, itemId, patch }, ctx) {
    const proposal = await requireProposal(ctx, proposalId)
    const item = requireItem(proposal, itemId)
    const params = editedParams(item.params, patch)
    if (sameJson(params, item.params)) return
    const command = ctx.commands.get(item.commandId)
    // Checked as the bus checks a call (unknown keys too), so applying it can't fail on params.
    if (command) {
      try {
        validateParams(command, params)
      } catch (error) {
        if (!(error instanceof CommandError)) throw error
        throw new CommandError(
          'invalidParams',
          `The edited change isn't valid for ${item.commandId}`,
          error.issues,
        )
      }
    }
    // Later items name the ids it makes: an edit keeps them.
    const kept = makesOf(item).filter((id) => names(item.params, new Set([id])))
    if (kept.some((id) => !names(params, new Set([id])))) {
      throw new CommandError('invalidParams', "The id of what this change creates can't be edited")
    }
    // Its stored dry run no longer holds; a pending proposal's previews are computed as it's read.
    await withItem(ctx, proposal, itemId, (current) => ({ ...current, params, preview: [] }))
  },
})

/**
 * `read` with a change to what schedules are computed from laid over it: its decks and presets
 * as the change leaves them, its global settings with their new values.
 */
function withChange(
  read: ReadTables,
  change: {
    decks: Map<string, DeckRow>
    presets: Map<string, PresetRow>
    settings: Record<string, JsonValue>
  },
): ReadTables {
  const rows = (table: TableName): Map<string, unknown> | null =>
    table === 'decks'
      ? change.decks
      : table === 'presets'
        ? change.presets
        : table === 'settings'
          ? new Map(Object.entries(change.settings).map(([id, value]) => [id, { id, value }]))
          : null
  return {
    ...read,
    get: async (table, id) => (rows(table)?.get(id) as never) ?? read.get(table, id),
    getMany: async (table, ids) => {
      const found = await read.getMany(table, ids)
      const laid = rows(table)
      return laid ? ids.map((id, i) => (laid.get(id) as never) ?? found[i]) : found
    },
    all: async (table) => {
      const laid = rows(table)
      const found = await read.all(table)
      if (!laid) return found
      const ids = new Set(found.map((row) => (row as { id: string }).id))
      return [
        ...found.map((row) => (laid.get((row as { id: string }).id) as never) ?? row),
        ...[...laid].filter(([id]) => !ids.has(id)).map(([, row]) => row as never),
      ]
    },
  }
}

export const proposalApply = defineCommand({
  id: 'proposal.apply',
  // The AI or MCP client that made it learns at once (a sync), never building on one dealt with.
  effects: ['syncAfter'],
  title: 'Apply changes',
  schema: z.object({ proposalId: entityId }),
  writes: true,
  ai: 'never',
  // Its items' blobs, checked before the transaction like a direct call's (nested runs don't).
  async blobs({ proposalId }, read) {
    const proposal = await read.store.get('proposals', proposalId)
    const blobs: string[] = []
    for (const item of proposal?.items.filter((i) => i.status === 'accepted') ?? []) {
      const command = read.commands.get(item.commandId)
      if (!command?.blobs) continue
      try {
        blobs.push(...(await command.blobs(validateParams(command, item.params), read)))
      } catch (error) {
        // Invalid params: applying it says why.
        if (!(error instanceof CommandError)) throw error
      }
    }
    return blobs
  },
  // What its included items leave schedules computed from, each read as those before it leave
  // them: what applying recalculates, which the interface asks about first when it's many.
  async reschedules({ proposalId }, read, commands) {
    const proposal = await read.get('proposals', proposalId)
    const change = {
      decks: new Map<string, DeckRow>(),
      presets: new Map<string, PresetRow>(),
      settings: {} as Record<string, JsonValue>,
    }
    if (proposal?.status !== 'pending') return {}
    for (const item of proposal.items.filter((i) => i.status === 'accepted')) {
      const command = commands.get(item.commandId)
      if (!command?.reschedules) continue
      let params: unknown
      try {
        params = validateParams(command, item.params)
      } catch (error) {
        // Invalid params: applying it says why.
        if (!(error instanceof CommandError)) throw error
        continue
      }
      const next = await command.reschedules(params, withChange(read, change), commands)
      for (const deck of next.decks ?? []) change.decks.set(deck.id, deck)
      for (const preset of next.presets ?? []) change.presets.set(preset.id, preset)
      Object.assign(change.settings, next.settings)
    }
    return {
      decks: [...change.decks.values()],
      presets: [...change.presets.values()],
      settings: change.settings,
    }
  },
  async execute({ proposalId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    const results: { itemId: string; commandId: string; result: unknown }[] = []
    // Applying again changes nothing; a discarded proposal can't be applied.
    if (proposal.status === 'applied') return { applied: 0, results }
    if (proposal.status === 'discarded') {
      throw new CommandError('failed', `Proposal ${proposalId} was discarded`)
    }
    // All or nothing: a failing item fails the whole apply and nothing changes.
    // Later items follow ids an earlier create resolved differently (a deck that already existed).
    const redirects = new Map<string, string>()
    for (const item of proposal.items.filter((i) => i.status === 'accepted')) {
      // Items come from synced data: check each is still something the AI may propose.
      if (ctx.commands.get(item.commandId)?.ai !== 'propose') {
        throw new CommandError('failed', `${item.commandId} can't be applied from a proposal`)
      }
      const params = redirectIds(item.params, redirects)
      const result = await ctx.execute(item.commandId, params, { proposalId })
      for (const [from, to] of returnedIdRedirects(params, result)) redirects.set(from, to)
      results.push({ itemId: item.itemId, commandId: item.commandId, result: result ?? null })
    }
    const applied = await requireProposal(ctx, proposalId)
    await ctx.store.put('proposals', { ...applied, status: 'applied', closedAt: ctx.clock.now() })
    return { applied: results.length, results }
  },
})

export const proposalDiscard = defineCommand({
  id: 'proposal.discard',
  effects: ['syncAfter'],
  title: 'Reject all',
  schema: z.object({ proposalId: entityId }),
  writes: true,
  undo: false,
  ai: 'never',
  async execute({ proposalId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    if (proposal.status === 'discarded') return
    if (proposal.status === 'applied') {
      throw new CommandError('failed', `Proposal ${proposalId} was already applied`)
    }
    await ctx.store.put('proposals', {
      ...proposal,
      status: 'discarded',
      closedAt: ctx.clock.now(),
    })
  },
})

export const proposalWithdraw = defineCommand({
  id: 'proposal.withdraw',
  title: 'Withdraw proposal',
  schema: z.object({ proposalId: entityId }),
  writes: true,
  undo: false,
  // The AI or MCP client takes back its own proposal at once (the user asked for something else):
  // it closes a proposal, never touches the library (registry: `AI_OWN_PROPOSALS`).
  ai: 'run',
  async execute({ proposalId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    if (ctx.actor === 'ai' || ctx.actor === 'mcp') {
      if (proposal.source.actor !== ctx.actor) {
        throw new CommandError('forbidden', `Proposal ${proposalId} isn't yours to withdraw`)
      }
    }
    if (proposal.status === 'discarded') return
    if (proposal.status === 'applied') {
      throw new CommandError('failed', `Proposal ${proposalId} was already applied`)
    }
    await ctx.store.put('proposals', {
      ...proposal,
      status: 'discarded',
      closedAt: ctx.clock.now(),
      withdrawn: true,
    })
  },
})

export const proposalItemWithdraw = defineCommand({
  id: 'proposal.item.withdraw',
  title: 'Withdraw proposed change',
  schema: itemRef,
  writes: true,
  undo: false,
  // The AI or MCP client takes back one change of its own pending proposal (to redo it, propose
  // it again): it edits a proposal, never the library (registry: `AI_OWN_PROPOSALS`).
  ai: 'run',
  async execute({ proposalId, itemId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    if ((ctx.actor === 'ai' || ctx.actor === 'mcp') && proposal.source.actor !== ctx.actor) {
      throw new CommandError('forbidden', `Proposal ${proposalId} isn't yours to change`)
    }
    // Already gone, or the proposal closed by withdrawing its last change: nothing to do.
    if (!proposal.items.some((item) => item.itemId === itemId)) {
      if (proposal.status === 'discarded') return
      requireItem(proposal, itemId)
    }
    if (proposal.status !== 'pending') {
      throw new CommandError('failed', `Proposal ${proposalId} is already ${proposal.status}`)
    }
    // A later change naming what this one creates (a topic, a deck, a note) would no longer apply.
    const [builds] = dependentsOf(proposal, itemId)
    if (builds) {
      throw new CommandError(
        'failed',
        `Item ${builds.itemId} (${builds.commandId}) builds on it: withdraw that one first, or the whole proposal`,
      )
    }
    const items = proposal.items.filter((other) => other.itemId !== itemId)
    await ctx.store.put('proposals', {
      ...proposal,
      items,
      // Its last change withdrawn, the proposal is withdrawn with it.
      ...(items.length === 0
        ? { status: 'discarded' as const, closedAt: ctx.clock.now(), withdrawn: true }
        : {}),
    })
    return {
      withdrawn: itemId,
      remaining: items.map((other) => ({ itemId: other.itemId, commandId: other.commandId })),
      ...(items.length === 0 ? { proposalWithdrawn: true } : {}),
    }
  },
})

/** How many of an item's cards the AI reads with the proposal; a page of one item's holds more. */
const ITEM_CARDS = { first: 5, page: 50 }

/** The cards (or notes) an item names: by id, in its order (a reposition's is its new order). */
function namedIds(item: ProposalItem): { key: 'cardIds' | 'noteIds'; ids: string[] } | null {
  const params = item.params as Record<string, unknown> | null
  for (const key of ['cardIds', 'noteIds'] as const) {
    const ids = params?.[key]
    if (Array.isArray(ids)) return { key, ids: ids.filter((id) => typeof id === 'string') }
  }
  return null
}

/** An item's long lists (a bulk change's thousands of ids) as how many and the first few. */
function shortParams(params: JsonValue): JsonValue {
  if (params === null || typeof params !== 'object' || Array.isArray(params)) return params
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) =>
      Array.isArray(value) && value.length > ITEM_CARDS.first * 2
        ? [key, { count: value.length, first: value.slice(0, ITEM_CARDS.first) }]
        : [key, value],
    ),
  )
}

export const proposalGet = defineQuery({
  id: 'proposal.get',
  title: 'Proposal',
  schema: z.object({
    proposalId: entityId,
    itemId: entityId
      .optional()
      .describe(
        `One item of the proposal: the cards (or a retag's notes) it names, ${ITEM_CARDS.page} at a time, in its order (a reposition's new order).`,
      ),
    cursor: z
      .string()
      .regex(/^\d+$/)
      .optional()
      .describe("With itemId: the item's nextCursor, for its next cards."),
  }),
  async run({ proposalId, itemId, cursor }, ctx) {
    const proposal = await ctx.store.get('proposals', proposalId)
    if (!proposal) throw new CommandError('notFound', `No proposal ${proposalId}`)
    if (itemId && !proposal.items.some((item) => item.itemId === itemId)) {
      throw new CommandError('notFound', `No item ${itemId} in proposal ${proposalId}`)
    }
    // What each item writes now, counted by table, and whether it applies.
    const drafts = (await currentItems(ctx, proposal)).map((item) => {
      const writes: Record<string, number> = {}
      for (const change of item.preview) writes[change.table] = (writes[change.table] ?? 0) + 1
      return { itemId: item.itemId, writes, error: item.error }
    })
    // The cards each item names, a few of each (or a page of one), with their questions.
    const decks = new Map((await liveDecks(ctx.store)).map((deck) => [deck.id, deck]))
    const contentOf = cardContents(ctx.store, decks)
    const offset = cursor ? Number(cursor) : 0
    const cards: ItemCards[] = []
    for (const item of proposal.items) {
      if (itemId && item.itemId !== itemId) continue
      const named = namedIds(item)
      if (!named) continue
      const size = itemId ? ITEM_CARDS.page : ITEM_CARDS.first
      const from = itemId ? offset : 0
      const page = named.ids.slice(from, from + size)
      const frontOf = async (card: CardRow | null | undefined) =>
        card && !card.deleted ? readable((await contentOf(card)).front, LIST_TEXT) : ''
      // A retag names notes: each shows its first card's question.
      const listed =
        named.key === 'cardIds'
          ? await Promise.all(
              (await ctx.store.getMany('cards', page)).map(async (card, i) => ({
                cardId: page[i]!,
                front: await frontOf(card),
              })),
            )
          : await Promise.all(
              (await ctx.store.whereMany('cards', 'noteId', page)).map(async (noteCards, i) => ({
                noteId: page[i]!,
                front: await frontOf(
                  noteCards
                    .filter((card) => !card.deleted)
                    .toSorted((a, b) => a.createdPosition - b.createdPosition)[0],
                ),
              })),
            )
      cards.push({
        itemId: item.itemId,
        total: named.ids.length,
        cards: listed,
        nextCursor: from + size < named.ids.length ? String(from + size) : null,
      })
    }
    return { ...proposal, drafts, cards, only: itemId ?? null }
  },
  /**
   * Each item's command, status and params (a long list as its count and first ids), what its dry
   * run writes counted by table, and the first cards it names with their questions, in its order:
   * never the rows it writes, which hold every card twice. With `itemId`, that item and a page of
   * its cards.
   */
  forAi: ({ items, drafts, cards, only, ...proposal }) => ({
    id: proposal.id,
    status: proposal.status,
    source: proposal.source,
    createdAt: proposal.createdAt,
    closedAt: proposal.closedAt,
    withdrawn: proposal.withdrawn,
    items: items
      .filter((item) => only === null || item.itemId === only)
      .map((item) => {
        const draft = drafts.find((d) => d.itemId === item.itemId)
        const listed = cards.find((c) => c.itemId === item.itemId)
        return {
          itemId: item.itemId,
          commandId: item.commandId,
          // Included in the proposal (or excluded by the user): the proposal applies or not as one.
          status: item.status === 'accepted' ? 'included' : 'excluded',
          // Its cards (or notes) are listed, with how many it names: not again in its params.
          params: shortParams(
            listed
              ? (Object.fromEntries(
                  Object.entries(item.params as object).filter(
                    ([key]) => key !== (namedIds(item)?.key ?? 'cardIds'),
                  ),
                ) as JsonValue)
              : item.params,
          ),
          writes: draft?.writes ?? {},
          ...(draft?.error ? { fails: draft.error } : {}),
          ...(listed ? { cards: listed } : {}),
        }
      }),
  }),
})

export const proposalList = defineQuery({
  id: 'proposal.list',
  title: 'Pending proposals',
  schema: z.object({
    status: z.enum(['pending', 'applied', 'discarded']).optional(),
    ...pageParams('proposals, the newest first'),
  }),
  async run(params, ctx) {
    const { status = 'pending' } = params
    const rows = (await ctx.store.all('proposals'))
      .filter((proposal) => proposal.status === status)
      .map(({ items, ...proposal }) => ({
        ...proposal,
        items: items.length,
        accepted: items.filter((item) => item.status === 'accepted').length,
      }))
    const order: PageOrder<(typeof rows)[number]> = {
      compare: (a, b) => b.createdAt - a.createdAt || compareIds(a.id, b.id),
      key: ({ id, createdAt }) => ({ id, createdAt }),
      scope: `proposal.list:${status}`,
    }
    if (!asksPage(params)) return rows.toSorted(order.compare)
    const { rows: page, paging } = pageOf(rows, order, params)
    return asPage('proposals', page, paging)
  },
})
