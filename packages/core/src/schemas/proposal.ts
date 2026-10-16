import { z } from 'zod'

export const proposalItemStatuses = ['accepted', 'rejected'] as const

/** A row a dry run of the item would write: what it held before and after (null: none). */
export const previewChange = z.object({
  table: z.string(),
  id: z.string(),
  before: z.json().nullable(),
  after: z.json().nullable(),
})
export type PreviewChange = z.infer<typeof previewChange>

export const proposalItem = z.object({
  /** The AI/MCP caller's id for the call that proposed it (retries reuse it). */
  requestId: z.string().optional(),
  itemId: z.string().min(1),
  commandId: z.string().min(1),
  params: z.json(),
  /** Items are included unless the user excludes them. */
  status: z.enum(proposalItemStatuses),
  preview: z.array(previewChange),
})
export type ProposalItem = z.infer<typeof proposalItem>

export const proposalStatuses = ['pending', 'applied', 'discarded'] as const
export type ProposalStatus = (typeof proposalStatuses)[number]
