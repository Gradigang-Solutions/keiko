import { derivedId, redirectIds, type ProposalRow, type ReadTables } from '@keiko/core'
import { problemOf, refusedBatch } from '../content/batch.ts'
import type { AnyCommand, BatchItem } from '../define.ts'
import { CommandError } from '../errors.ts'
import { validateParams } from '../validate.ts'
import { draftedItem, invokeChecked, previewOf, replayed, type DryRun } from './dryRun.ts'

export interface DraftedBatchItem extends BatchItem {
  makes: string[]
}

export async function draftBatch(
  run: DryRun,
  def: AnyCommand,
  parsed: unknown,
  proposalId: string | undefined,
): Promise<DraftedBatchItem[]> {
  const total = (parsed as { notes: unknown[] }).notes.length
  const { result } = await run.transact(async (tx) => {
    const redirects = await replayed(run, tx, proposalId)
    const { calls, problems } = await def.batch!.expand(
      redirectIds(parsed as never, redirects),
      run.context(def),
    )
    const items: DraftedBatchItem[] = []
    for (const { at, commandId, params } of calls) {
      tx.step()
      try {
        const command = run.commands.get(commandId)!
        const checked = validateParams(command, params)
        const made = await invokeChecked(run, command, checked, tx)
        const drafted = draftedItem(command, params, checked, made, tx.step())
        items.push({
          at,
          commandId,
          params: drafted.params,
          preview: previewOf(drafted.changes),
          makes: drafted.makes,
        })
      } catch (error) {
        if (!(error instanceof CommandError)) throw error
        problems.push(problemOf(at, error))
      }
    }
    if (problems.length > 0) throw refusedBatch(problems, total)
    if (items.length === 0)
      throw new CommandError('failed', 'Nothing to change: every note is already as given')
    return items
  })
  return result
}

const SEPARATOR = '#'

export const batchRequest = (requestId: string, params: unknown) =>
  `${requestId}${SEPARATOR}${derivedId(JSON.stringify(params))}`

export const itemRequest = (batch: string, at: number) => `${batch}${SEPARATOR}${at}`

export function refuseReused(proposal: ProposalRow, requestId: string, commandId: string | null) {
  const taken = proposal.items.some(
    (item) =>
      item.requestId?.startsWith(`${requestId}${SEPARATOR}`) ||
      (item.requestId === requestId && item.commandId !== commandId),
  )
  if (taken)
    throw new CommandError(
      'failed',
      `This retry id already proposed another change (proposal ${proposal.id}): give this one its own`,
    )
}

export async function batchOfRequest(
  read: ReadTables,
  requestId: string,
  params: unknown,
): Promise<{ proposal: ProposalRow; itemId: string; items: BatchItem[] } | null> {
  const prefix = `${batchRequest(requestId, params)}${SEPARATOR}`
  const proposals = await read.all('proposals')
  for (const proposal of proposals) {
    const items = proposal.items.flatMap((item) =>
      item.requestId?.startsWith(prefix)
        ? [
            {
              at: Number(item.requestId.slice(prefix.length)),
              commandId: item.commandId,
              params: item.params,
              preview: item.preview,
              itemId: item.itemId,
            },
          ]
        : [],
    )
    if (items[0]) return { proposal, itemId: items[0].itemId, items }
  }
  for (const proposal of proposals)
    if (proposal.status === 'pending') refuseReused(proposal, requestId, null)
  return null
}
