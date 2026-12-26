import { derivedId, redirectIds, type ProposalRow, type ReadTables } from '@keiko/core'
import { problemOf, refusedBatch } from '../content/batch.ts'
import { cardProblems } from '../content/problems.ts'
import type { NoteFile } from '../content/files.ts'
import type { AnyCommand, Batch, BatchItem } from '../define.ts'
import { CommandError } from '../errors.ts'
import { validateParams } from '../validate.ts'
import { pastLimit, requireOpen, sizeOf } from './commands.ts'
import {
  draftedItem,
  imagesFor,
  invokeChecked,
  previewOf,
  replayed,
  type DryRun,
} from './dryRun.ts'

export interface DraftedBatchItem extends BatchItem {
  makes: string[]
}

export async function draftBatch(
  run: DryRun,
  def: AnyCommand,
  parsed: unknown,
  proposalId: string | undefined,
  files: readonly NoteFile[] | undefined,
): Promise<{ items: DraftedBatchItem[]; told: Batch['told'] }> {
  const total = (parsed as { notes: unknown[] }).notes.length
  const { result } = await run.transact(async (tx) => {
    const redirects = await replayed(run, tx, proposalId)
    const { calls, problems, told } = await def.batch!.expand(
      parsed,
      run.context(def),
      await imagesFor(tx, proposalId, files),
    )
    const decks = calls.filter((call) => call.commandId === 'deck.create')
    await requireOpen(
      tx,
      { ...(proposalId ? { proposalId } : {}), startIfClosed: true },
      decks.map((call) => call.params),
    )
    const items: DraftedBatchItem[] = []
    let bytes = 0
    for (const { at, commandId, params } of calls) {
      await run.pace.breathe()
      tx.step()
      try {
        const command = run.commands.get(commandId)!
        const checked = validateParams(command, redirectIds(params, redirects))
        const made = await invokeChecked(run, command, checked, tx)
        const drafted = draftedItem(command, params, checked, made, tx.step())
        const { makes } = drafted
        const item = {
          commandId,
          params: drafted.params,
          preview: previewOf(drafted.changes),
          makes,
        }
        items.push({ at, ...item })
        bytes += sizeOf(item)
      } catch (error) {
        if (!(error instanceof CommandError)) throw error
        problems.push(problemOf(at, error))
      }
      if (pastLimit(bytes))
        throw new CommandError(
          'failed',
          `Nothing was written: these ${total} notes are past the 24 MB a proposal can hold (it syncs as one row), at notes.${Math.min(at, total - 1)}. Send them in several proposals.`,
        )
    }
    if (problems.length > 0) throw refusedBatch(problems, total)
    if (items.length === 0)
      throw new CommandError('failed', 'Nothing to change: every note is already as given')
    const found = def.looks
      ? await cardProblems(
          tx,
          items.flatMap((item) => item.preview),
          run.pace,
        )
      : {}
    return { items, told: { ...told, ...found } }
  })
  return result
}

const SEPARATOR = '#'
const OF_BATCH = /^[0-9a-f-]{36}#\d+$/

const sorted = (_key: string, value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
    : value

export const batchRequest = (requestId: string, params: unknown) =>
  `${requestId}${SEPARATOR}${derivedId(JSON.stringify(params, sorted))}`

export const itemRequest = (batch: string, at: number) => `${batch}${SEPARATOR}${at}`

export function refuseReused(proposal: ProposalRow, requestId: string, commandId: string | null) {
  const prefix = `${requestId}${SEPARATOR}`
  const taken = proposal.items.some(
    ({ requestId: used, commandId: made }) =>
      (used?.startsWith(prefix) && OF_BATCH.test(used.slice(prefix.length))) ||
      (used === requestId && made !== commandId),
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
): Promise<{
  proposal: ProposalRow
  itemId: string
  lastItemId: string
  items: BatchItem[]
} | null> {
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
              leftOut: item.status === 'rejected',
            },
          ]
        : [],
    )
    const last = items.at(-1)
    if (items[0] && last)
      return { proposal, itemId: items[0].itemId, lastItemId: last.itemId, items }
  }
  for (const proposal of proposals)
    if (proposal.status === 'pending') refuseReused(proposal, requestId, null)
  return null
}
