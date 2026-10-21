import { z } from 'zod'

export const proposalItemStatuses = ['accepted', 'rejected'] as const

export const previewChange = z.object({
  table: z.string(),
  id: z.string(),
  before: z.json().nullable(),
  after: z.json().nullable(),
})
export type PreviewChange = z.infer<typeof previewChange>

export const proposalItem = z.object({
  requestId: z.string().optional(),
  itemId: z.string().min(1),
  commandId: z.string().min(1),
  params: z.json(),
  status: z.enum(proposalItemStatuses),
  preview: z.array(previewChange),
  makes: z.array(z.string()).optional(),
})
export type ProposalItem = z.infer<typeof proposalItem>

export const proposalStatuses = ['pending', 'applied', 'discarded'] as const
export type ProposalStatus = (typeof proposalStatuses)[number]
