import type { ProposalItem, ProposalRow, ReadTables } from '@keiko/core'
import { isExternal } from '../actors.ts'
import type { DraftItem, QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { createdCards } from '../proposal/changed.ts'
import { currentItems } from '../proposal/commands.ts'
import { createSettingsReader } from '../settings/read.ts'
import { entityId } from './lookup.ts'
import { proposalTerms } from './search.ts'

export type ItemsOf = (proposal: ProposalRow) => Promise<readonly ProposalItem[]>

export const proposalParam = entityId
  .optional()
  .describe('Reads the library as it would be with this pending proposal applied.')

export const through = (ctx: QueryContext, store: ReadTables): QueryContext => ({
  ...ctx,
  store,
  settings: createSettingsReader(store),
})

export function itemsIn(own: ProposalRow, drafts: readonly DraftItem[]): ItemsOf {
  const changes = new Map(drafts.map((draft) => [draft.itemId, draft.changes]))
  return async (proposal) =>
    proposal.id === own.id
      ? proposal.items.map((item) => ({ ...item, preview: changes.get(item.itemId) ?? [] }))
      : proposal.items
}

export async function asApplied<R>(
  ctx: QueryContext,
  { query, proposalId }: { query: string; proposalId?: string | undefined },
  read: (ctx: QueryContext, itemsOf: ItemsOf) => Promise<R>,
): Promise<R> {
  const library = () => read(ctx, (proposal) => currentItems(ctx, proposal))
  const terms = proposalId || !isExternal(ctx.actor) ? [] : proposalTerms(query)
  const [named, ...others] = new Set(terms.map((term) => term.proposalId))
  const id = proposalId ?? (others.length === 0 ? named : undefined)
  if (!id) return library()
  const proposal = await ctx.store.get('proposals', id)
  if (!proposal) throw new CommandError('notFound', `No proposal ${id}`)
  if (proposal.status === 'discarded' && proposalId)
    throw new CommandError(
      'failed',
      `Proposal ${id} was ${proposal.withdrawn ? 'withdrawn' : 'rejected'}`,
    )
  if (proposal.status !== 'pending') return library()
  const whole = proposalId || terms.some((term) => term.itemId === null)
  const items = new Set(terms.map((term) => term.itemId))
  const ahead = await ctx.inProposal(proposal, async (store, drafts) => {
    const makes = drafts.some(
      (draft) => (whole || items.has(draft.itemId)) && createdCards(draft.changes).length > 0,
    )
    if (!proposalId && !makes) return null
    return { found: await read(through(ctx, store), itemsIn(proposal, drafts)) }
  })
  return ahead ? ahead.found : library()
}
