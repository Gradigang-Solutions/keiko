import {
  redirectIds,
  returnedIdRedirects,
  type JsonValue,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  type ReadTables,
  type RowChange,
  type Transaction,
} from '@keiko/core'
import type { AnyCommand, CommandContext, DraftItem } from '../define.ts'
import { filesOf, imagesOf, readImages, type Images, type NoteFile } from '../content/files.ts'
import { cardProblems } from '../content/problems.ts'
import { CommandError } from '../errors.ts'
import type { Renderer } from '../content/renderer.ts'
import { rescheduleReach } from '../review/queries.ts'
import { validateParams } from '../validate.ts'

/** One run of the bus, whose transaction is rolled back. */
export interface DryRun {
  transact<R>(fn: (tx: Transaction) => Promise<R>): Promise<{ result: R; changes: RowChange[] }>
  invoke(def: AnyCommand, params: unknown): Promise<unknown>
  context(def: AnyCommand): CommandContext
  readonly renderer: Renderer
  readonly commands: ReadonlyMap<string, AnyCommand>
}

export const previewOf = (changes: readonly RowChange[]): PreviewChange[] =>
  JSON.parse(
    JSON.stringify(changes.map(({ table, id, before, after }) => ({ table, id, before, after }))),
  ) as PreviewChange[]

/** `params` with the ids a create made and wasn't given, under the keys it returned them as. */
function pinnedIds(
  def: AnyCommand,
  params: JsonValue,
  result: unknown,
  created: ReadonlySet<string>,
): JsonValue {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return params
  if (!result || typeof result !== 'object') return params
  let pinned = params
  for (const [key, value] of Object.entries(result)) {
    if (!key.endsWith('Id') || typeof value !== 'string' || !created.has(value)) continue
    if (key in pinned) continue
    const next = { ...pinned, [key]: value }
    try {
      validateParams(def, next)
      pinned = next
    } catch (error) {
      // Not a param it takes: left as it was.
      if (!(error instanceof CommandError)) throw error
    }
  }
  return pinned
}

export interface DraftCall {
  /** The params the proposal stores: frozen, with the ids it made pinned. */
  params: JsonValue
  summary?: string
  made: unknown
  /** The ids it creates, for later items to name. */
  makes: string[]
  changes: RowChange[]
}

export interface ItemOfRequest {
  proposalId: string
  item: ProposalItem
  earlier: ProposalItem[]
  needed: ProposalItem[]
}

async function replay(
  run: DryRun,
  items: readonly ProposalItem[],
  redirects: Map<string, string>,
): Promise<unknown> {
  let result: unknown
  for (const item of items) {
    await run.renderer.pace.breathe()
    const def = run.commands.get(item.commandId)
    if (!def) continue
    try {
      const params = redirectIds(item.params, redirects)
      result = await run.invoke(def, validateParams(def, params))
      for (const [from, to] of returnedIdRedirects(params, result)) redirects.set(from, to)
    } catch (error) {
      if (!(error instanceof CommandError)) throw error
      throw new CommandError(
        error.code,
        `An earlier change in this proposal no longer applies (${item.commandId}: ${error.message})`,
        error.issues,
      )
    }
  }
  return result
}

export async function draftedAgain(
  run: DryRun,
  { item, earlier, needed }: Pick<ItemOfRequest, 'item' | 'earlier' | 'needed'>,
): Promise<{ made?: unknown }> {
  for (const before of [earlier, needed]) {
    try {
      const made = await run.transact(() => replay(run, [...before, item], new Map()))
      return made.result === undefined ? {} : { made: made.result }
    } catch (error) {
      if (!(error instanceof CommandError)) throw error
    }
  }
  return {}
}

export async function replayed(
  run: DryRun,
  tx: Transaction,
  proposalId: string | undefined,
): Promise<Map<string, string>> {
  const given = proposalId ? await tx.get('proposals', proposalId) : undefined
  const earlier = given?.status === 'pending' ? given : undefined
  // A create that found the thing already there (a deck by name) returns another id; later
  // items follow it.
  const redirects = new Map<string, string>()
  if (earlier) await replay(run, included(earlier), redirects)
  return redirects
}

export interface SentWith {
  proposalId?: string | undefined
  files?: readonly NoteFile[] | undefined
  dryRun?: unknown
}

export async function imagesFor(
  read: ReadTables,
  { proposalId, files = [], dryRun }: SentWith,
): Promise<Images> {
  const given = proposalId ? await read.get('proposals', proposalId) : undefined
  const earlier = given?.status === 'pending' ? filesOf(given.items) : []
  return dryRun ? imagesOf(files, earlier) : readImages(files, earlier)
}

export async function invokeChecked(
  run: DryRun,
  def: AnyCommand,
  parsed: unknown,
  tx: Transaction,
): Promise<unknown> {
  // Only a problem the change brings refuses the call; one that was there before (an edit to a
  // note that already broke a rule) doesn't.
  const check = def.checkProposal
  const prior = check ? await check(parsed, undefined, tx, run.renderer) : []
  const made: unknown = await run.invoke(def, parsed)
  const after = check ? await check(parsed, made, tx, run.renderer) : []
  const brought = after.filter(
    (problem) =>
      !problem.hidden &&
      !prior.some(
        (p) =>
          p.code === problem.code &&
          p.subject === problem.subject &&
          (problem.size ?? 0) <= (p.size ?? 0),
      ),
  )
  if (brought.length > 0)
    throw new CommandError('failed', brought.map((problem) => problem.message).join('\n'))
  return made
}

export function draftedItem(
  def: AnyCommand,
  stored: JsonValue,
  parsed: unknown,
  made: unknown,
  changes: RowChange[],
): Pick<DraftCall, 'params' | 'makes' | 'changes'> {
  // An id it made that the call didn't choose is stored with it, so applying makes that one,
  // which later changes name, even once an edit changes what it's made from.
  const created = new Set(changes.filter((c) => c.before === null).map((c) => c.id))
  return {
    params: pinnedIds(def, stored, made, created),
    makes: [...new Set([...created, ...returnedIdRedirects(parsed as JsonValue, made).keys()])],
    changes,
  }
}

const withoutFiles = (params: unknown) => {
  const { files: _, ...rest } = params as { files?: unknown }
  return rest
}

function withIdsOf(given: JsonValue, frozen: JsonValue, redirects: ReadonlyMap<string, string>) {
  if (redirects.size === 0) return frozen
  const ids = Object.entries(given as Record<string, JsonValue>).filter(
    ([, value]) => typeof value === 'string' && redirects.has(value),
  )
  return { ...(frozen as Record<string, JsonValue>), ...Object.fromEntries(ids) }
}

/** Previewed on top of the proposal's earlier included items, so it can build on them. */
export async function draftCall(
  run: DryRun,
  def: AnyCommand,
  params: unknown,
  parsed: unknown,
  call: SentWith,
): Promise<DraftCall> {
  const given = params as JsonValue
  const { result: draft } = await run.transact(async (tx) => {
    const redirects = await replayed(run, tx, call.proposalId)
    tx.step()
    // Made exact on the library as the earlier items leave it: what's stored is what applies.
    const frozen = def.freeze
      ? await def.freeze(
          withoutFiles(validateParams(def, redirectIds(given, redirects))),
          run.context(def),
          await imagesFor(tx, call),
        )
      : null
    const stored = frozen ? withIdsOf(given, frozen.params as JsonValue, redirects) : given
    const redirected =
      redirects.size || frozen ? validateParams(def, redirectIds(stored, redirects)) : parsed
    const made = await invokeChecked(run, def, redirected, tx)
    const drafted = draftedItem(def, stored, redirected, made, tx.step())
    const found = {
      ...frozen?.told,
      ...(def.looks ? await cardProblems(tx, drafted.changes, run.renderer) : {}),
    }
    return {
      ...drafted,
      ...(frozen?.summary ? { summary: frozen.summary } : {}),
      made: Object.keys(found).length > 0 ? { ...found, ...(made as object | undefined) } : made,
    }
  })
  return draft
}

/** An item that can't run says why; the later ones still run. */
async function draftItems(
  run: DryRun,
  tx: Transaction,
  items: readonly ProposalItem[],
  redirects: Map<string, string>,
): Promise<DraftItem[]> {
  const drafts: DraftItem[] = []
  for (const item of items) {
    await run.renderer.pace.breathe()
    let error: string | null = null
    let rescheduled: DraftItem['rescheduled'] = null
    try {
      const def = run.commands.get(item.commandId)
      // Items come from synced data: one applying would refuse fails here too.
      if (def?.ai !== 'propose') {
        throw new CommandError('failed', `${item.commandId} can't be applied from a proposal`)
      }
      const params = redirectIds(item.params, redirects)
      const parsed = validateParams(def, params)
      rescheduled = await rescheduleReach(def, parsed, tx, run.commands)
      const result = await run.invoke(def, parsed)
      for (const [from, to] of returnedIdRedirects(params, result)) redirects.set(from, to)
    } catch (failure) {
      if (!(failure instanceof CommandError)) throw failure
      error = failure.message
    }
    drafts.push({ itemId: item.itemId, changes: previewOf(tx.step()), error, rescheduled })
  }
  return drafts
}

const included = ({ items }: ProposalRow) => items.filter((item) => item.status === 'accepted')

export async function draftProposal(run: DryRun, proposal: ProposalRow): Promise<DraftItem[]> {
  const ordered = [
    ...included(proposal),
    ...proposal.items.filter((item) => item.status !== 'accepted'),
  ]
  const { result } = await run.transact((tx) => draftItems(run, tx, ordered, new Map()))
  const drafts = new Map(result.map((draft) => [draft.itemId, draft]))
  return proposal.items.map((item) => drafts.get(item.itemId)!)
}

export async function readInProposal<R>(
  run: DryRun,
  proposal: ProposalRow,
  read: (tables: ReadTables, drafts: DraftItem[]) => Promise<R>,
): Promise<R> {
  const { result } = await run.transact(async (tx) =>
    read(tx, await draftItems(run, tx, included(proposal), new Map())),
  )
  return result
}
