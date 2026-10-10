import { z } from 'zod'
import { defineEvent } from './define.ts'

export const proposalItemStatuses = ['accepted', 'rejected'] as const

/** A preview of what the item would change: the events a dry run produced. */
export const previewEvent = z.object({
  type: z.string(),
  entity: z.object({ kind: z.string(), id: z.string() }),
  data: z.json(),
})

export const proposalItem = z.object({
  /** The AI/MCP caller's id for the call that proposed it (retries reuse it). */
  requestId: z.string().optional(),
  itemId: z.string().min(1),
  commandId: z.string().min(1),
  params: z.json(),
  /** Items are included unless the user excludes them. */
  status: z.enum(proposalItemStatuses),
  preview: z.array(previewEvent),
})
export type ProposalItem = z.infer<typeof proposalItem>

/**
 * Changes the AI or MCP wants to make to user data. Proposals sync, so one made via MCP on one
 * device can be reviewed on another. Entity is the proposal.
 */
export const ProposalCreated = defineEvent({
  type: 'ProposalCreated',
  entity: 'proposal',
  schema: z.object({
    source: z.object({ actor: z.enum(['ai', 'mcp']), chatId: z.string().nullable() }),
    createdAt: z.number(),
  }),
})
export const ProposalItemAdded = defineEvent({
  type: 'ProposalItemAdded',
  entity: 'proposal',
  schema: z.object({ item: proposalItem }),
})
export const ProposalItemStatusChanged = defineEvent({
  type: 'ProposalItemStatusChanged',
  entity: 'proposal',
  schema: z.object({
    itemId: z.string().min(1),
    status: z.enum(proposalItemStatuses),
    previous: z.enum(proposalItemStatuses),
  }),
})
export const ProposalItemUpdated = defineEvent({
  type: 'ProposalItemUpdated',
  entity: 'proposal',
  schema: z.object({
    itemId: z.string().min(1),
    params: z.json(),
    preview: z.array(previewEvent),
    previous: z.object({ params: z.json(), preview: z.array(previewEvent) }),
  }),
})
export const proposalStatuses = ['pending', 'applied', 'discarded'] as const
export const ProposalStatusChanged = defineEvent({
  type: 'ProposalStatusChanged',
  entity: 'proposal',
  schema: z.object({
    status: z.enum(proposalStatuses),
    previous: z.enum(proposalStatuses),
    at: z.number(),
  }),
})
