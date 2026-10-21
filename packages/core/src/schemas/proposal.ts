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
  /**
   * The rows its dry run wrote when it was proposed: what a closed proposal shows it did. A
   * pending proposal's are computed again as it's read (a dry run of its items in order).
   */
  preview: z.array(previewChange),
  /**
   * The ids it makes for later items to name (a deck, a topic, a note it creates; an id it was
   * given that a create resolved to another), as its dry run found them when it was proposed.
   * What a later item builds on: absent on items proposed before it was recorded.
   */
  makes: z.array(z.string()).optional(),
})
export type ProposalItem = z.infer<typeof proposalItem>

export const proposalStatuses = ['pending', 'applied', 'discarded'] as const
export type ProposalStatus = (typeof proposalStatuses)[number]
