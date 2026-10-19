import {
  sameJson,
  redirectIds,
  returnedIdRedirects,
  type IdGenerator,
  type JsonValue,
  type PreviewChange,
  type ProposalRow,
} from '@keiko/core'
import { z } from 'zod'
import { entityId } from '../content/lookup.ts'
import { defineCommand, defineQuery, type CommandContext, type CommandStore } from '../define.ts'
import { CommandError } from '../errors.ts'
import { validateParams } from '../validate.ts'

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
  await store.put('proposals', {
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
  })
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

export const proposalGet = defineQuery({
  id: 'proposal.get',
  title: 'Proposal',
  schema: z.object({ proposalId: entityId }),
  async run({ proposalId }, ctx) {
    const proposal = await ctx.store.get('proposals', proposalId)
    if (!proposal) throw new CommandError('notFound', `No proposal ${proposalId}`)
    return proposal
  },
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
