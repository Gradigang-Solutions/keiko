import {
  sameJson,
  redirectIds,
  returnedIdRedirects,
  type CardRow,
  type IdGenerator,
  type JsonValue,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  utf8Length,
} from '@keiko/core'
import { z } from 'zod'
import { isExternal } from '../actors.ts'
import { LIST_TEXT, readable } from '../ai/views.ts'
import { entityId, liveDecks } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { defineCommand, defineQuery, type CommandContext, type CommandStore } from '../define.ts'
import { CommandError } from '../errors.ts'
import { validateParams } from '../validate.ts'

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
  source: ProposalRow['source']
  commandId: string
  params: JsonValue
  /** The rows the change would write, as a dry run of it found them. */
  preview: PreviewChange[]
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
  // A retried call (same request id) returns what it proposed the first time.
  if (change.requestId) {
    for (const proposal of await store.all('proposals')) {
      const item = proposal.items.find((i) => i.requestId === change.requestId)
      if (item) return { proposalId: proposal.id, itemId: item.itemId }
    }
  }
  let proposal: ProposalRow
  if (change.proposalId) {
    const found = await store.get('proposals', change.proposalId)
    if (!found || found.status !== 'pending') {
      throw new CommandError('failed', `No pending proposal ${change.proposalId}`)
    }
    proposal = found
  } else {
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

function itemStatusCommand(status: 'accepted' | 'rejected') {
  return async (
    { proposalId, itemId }: { proposalId: string; itemId: string },
    ctx: CommandContext,
  ) => {
    // A repeat changes nothing, even once the proposal is applied or discarded.
    const item = requireItem(await requireProposal(ctx, proposalId, false), itemId)
    if (item.status === status) return
    const proposal = await requireProposal(ctx, proposalId)
    await withItem(ctx, proposal, itemId, (current) => ({ ...current, status }))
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
    // The stored preview is now stale; interfaces re-render it with `bus.preview`.
    await withItem(ctx, proposal, itemId, (current) => ({ ...current, params, preview: [] }))
  },
})

export const proposalApply = defineCommand({
  id: 'proposal.apply',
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
    const at = proposal.items.findIndex((item) => item.itemId === itemId)
    const item = proposal.items[at]!
    // A later change naming what this one creates (a topic, a deck, a note) would no longer apply.
    const made = item.preview.filter((change) => change.before === null).map((change) => change.id)
    const builds = proposal.items
      .slice(at + 1)
      .find((later) => made.some((id) => JSON.stringify(later.params).includes(JSON.stringify(id))))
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
    // The interfaces read the row; the AI reads the cards each item names, a few of each (or a
    // page of one), with their questions.
    if (!isExternal(ctx.actor)) return { ...proposal, cards: [], only: null }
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
    return { ...proposal, cards, only: itemId ?? null }
  },
  /**
   * Each item's command, status and params (a long list as its count and first ids), what its dry
   * run writes counted by table, and the first cards it names with their questions, in its order:
   * never the rows it writes, which hold every card twice. With `itemId`, that item and a page of
   * its cards.
   */
  forAi: ({ items, cards, only, ...proposal }) => ({
    id: proposal.id,
    status: proposal.status,
    source: proposal.source,
    createdAt: proposal.createdAt,
    closedAt: proposal.closedAt,
    withdrawn: proposal.withdrawn,
    items: items
      .filter((item) => only === null || item.itemId === only)
      .map((item) => {
        const rows: Record<string, number> = {}
        for (const change of item.preview) rows[change.table] = (rows[change.table] ?? 0) + 1
        const listed = cards.find((c) => c.itemId === item.itemId)
        return {
          itemId: item.itemId,
          commandId: item.commandId,
          // Included in the proposal (or excluded by the user): the proposal applies or not as one.
          status: item.status === 'accepted' ? 'included' : 'excluded',
          // Its cards (or notes) are listed, with how many it names: not again in its params.
          params: shortParams(
            listed
              ? { ...(item.params as object), [namedIds(item)?.key ?? 'cardIds']: [] }
              : item.params,
          ),
          writes: rows,
          ...(listed ? { cards: listed } : {}),
        }
      }),
  }),
})

export const proposalList = defineQuery({
  id: 'proposal.list',
  title: 'Pending proposals',
  schema: z.object({ status: z.enum(['pending', 'applied', 'discarded']).optional() }),
  async run({ status = 'pending' }, ctx) {
    return (await ctx.store.all('proposals'))
      .filter((proposal) => proposal.status === status)
      .toSorted((a, b) => b.createdAt - a.createdAt)
      .map(({ items, ...proposal }) => ({
        ...proposal,
        items: items.length,
        accepted: items.filter((item) => item.status === 'accepted').length,
      }))
  },
})
