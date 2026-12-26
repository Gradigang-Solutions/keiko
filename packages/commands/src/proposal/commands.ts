import {
  sameJson,
  redirectIds,
  returnedIdRedirects,
  type CardRow,
  type DeckRow,
  type IdGenerator,
  type JsonValue,
  type PresetRow,
  type PreviewChange,
  type ProposalItem,
  type ProposalRow,
  type ReadTables,
  type TableName,
  utf8Length,
} from '@keiko/core'
import { z } from 'zod'
import { refuseReused } from './batch.ts'
import type { ItemOfRequest } from './dryRun.ts'
import { carrying, filesOf } from '../content/files.ts'
import { clip, faceText, LIST_TEXT, readable, markedText } from '../ai/views.ts'
import { entityId, liveDecks } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import {
  defineCommand,
  defineQuery,
  type CommandContext,
  type CommandStore,
  type DraftItem,
  type QueryContext,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { asksPage, asPage, compareIds, pageOf, pageParams } from '../paging.ts'
import { takesFiles, takesParams, validateParams } from '../validate.ts'

type CurrentItem = ProposalItem & Pick<DraftItem, 'error' | 'rescheduled'>

/** A pending proposal's dry-run on the library as it is; a closed one's as they were proposed. */
export async function currentItems(
  ctx: QueryContext,
  proposal: ProposalRow,
): Promise<CurrentItem[]> {
  if (proposal.status !== 'pending')
    return proposal.items.map((item) => ({ ...item, error: null, rescheduled: null }))
  const drafts = await ctx.dryRun(proposal)
  // The dry run reads through its own transaction: the tables it writes are read here too, so an
  // interface reading this again when they change does.
  const tables = new Set(drafts.flatMap((draft) => draft.changes.map((change) => change.table)))
  for (const table of tables) await ctx.store.getMany(table as TableName, [])
  return proposal.items.map((item, i) => {
    const { changes, error, rescheduled } = drafts[i]!
    return { ...item, preview: changes, error, rescheduled }
  })
}

interface CardFront {
  front: string
  marked: string
}

/** @public Named in the declarations emitted for what returns it. */
export interface ItemCards {
  itemId: string
  total: number
  cards: (({ cardId: string } | { noteId: string }) & CardFront)[]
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
  startIfClosed?: boolean
  source: ProposalRow['source']
  items: {
    commandId: string
    params: JsonValue
    preview: PreviewChange[]
    makes: string[]
    requestId?: string | undefined
  }[]
}

/**
 * As the JSON its row syncs as: one row can't be split, and a sync request takes 32 MB. About
 * 37,000 cards of a bulk change.
 */
const MAX_PROPOSAL_BYTES = 24 * 1024 * 1024

export const sizeOf = (value: unknown) => utf8Length(JSON.stringify(value))

export const pastLimit = (bytes: number) => bytes > MAX_PROPOSAL_BYTES

export async function itemOfRequest(
  read: ReadTables,
  requestId: string,
  commandId: string,
): Promise<ItemOfRequest | null> {
  for (const proposal of await read.all('proposals')) {
    if (proposal.status !== 'pending') continue
    refuseReused(proposal, requestId, commandId)
    const at = proposal.items.findIndex((item) => item.requestId === requestId)
    if (at < 0) continue
    const item = proposal.items[at]!
    const required = new Set(requirementsOf(proposal, new Set([item.itemId])))
    const before = proposal.items.slice(0, at)
    return {
      proposalId: proposal.id,
      item,
      earlier: before.filter((other) => other.status === 'accepted' || required.has(other)),
      needed: before.filter((other) => required.has(other)),
    }
  }
  return null
}

export async function requireOpen(
  read: ReadTables,
  { proposalId, startIfClosed }: { proposalId?: string; startIfClosed?: boolean },
  params: unknown,
) {
  const proposal = proposalId ? await read.get('proposals', proposalId) : undefined
  if (!proposal) return
  if (proposal.status !== 'pending') {
    if (startIfClosed) return
    throw new CommandError(
      'failed',
      `No pending proposal ${proposal.id}: it was ${proposal.status} and takes no more changes. Start another by leaving proposalId out${proposal.status === 'discarded' ? ', proposing again the deck or topic these changes need' : ''}`,
    )
  }
  for (const item of proposal.items) {
    if (item.status === 'accepted' || !names(params, new Set(makesOf(item)))) continue
    const { name } = item.params as { name?: unknown }
    throw new CommandError(
      'failed',
      `The user left out what this builds on (${item.commandId}${typeof name === 'string' ? ` “${name}”` : ''}, item ${item.itemId}): ask them, or build on something else`,
    )
  }
}

/** Replaces the command's `execute`, in its own run: the AI only ever calls regular commands. */
export async function writeProposal(
  store: CommandStore,
  ids: IdGenerator,
  now: number,
  change: ProposedChange,
) {
  const found = change.proposalId ? await store.get('proposals', change.proposalId) : undefined
  if (change.proposalId && found?.status !== 'pending' && !(found && change.startIfClosed)) {
    throw new CommandError('failed', `No pending proposal ${change.proposalId}`)
  }
  let proposal: ProposalRow
  if (found?.status === 'pending') proposal = found
  else {
    proposal = {
      id: ids.next(),
      status: 'pending',
      source: change.source,
      items: [],
      createdAt: now,
      closedAt: null,
    }
  }
  const itemIds = change.items.map(() => ids.next())
  const row: ProposalRow = {
    ...proposal,
    items: [
      ...proposal.items,
      ...change.items.map(({ requestId, commandId, params, preview, makes }, i) => ({
        itemId: itemIds[i]!,
        ...(requestId ? { requestId } : {}),
        commandId,
        params,
        status: 'accepted' as const,
        preview,
        makes,
      })),
    ],
  }
  const bytes = sizeOf(row)
  if (pastLimit(bytes)) {
    const mb = (n: number) => `${Math.ceil(n / (1024 * 1024))} MB`
    throw new CommandError(
      'failed',
      `This change would make the proposal ${mb(bytes)}, past the ${mb(MAX_PROPOSAL_BYTES)} one can hold (it syncs as one row). Split it, or narrow its query${change.proposalId ? ' and start a new proposal' : ''}.`,
    )
  }
  await store.put('proposals', row)
  return { proposalId: proposal.id, itemIds }
}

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

/** As recorded, or (an item proposed before that) its dry run's new rows. */
const makesOf = (item: ProposalItem): readonly string[] =>
  item.makes ?? item.preview.filter((change) => change.before === null).map((change) => change.id)

const KEPT_CLOSED = new Set(['cards', 'scheduleChanges'])

export const closing = (proposal: ProposalRow): ProposalRow => ({
  ...proposal,
  items: proposal.items.map((item) => ({
    ...item,
    preview: item.preview.filter((change) => KEPT_CLOSED.has(change.table)),
    makes: [...makesOf(item)],
  })),
})

export const closedAlready = (proposal: ProposalRow) =>
  proposal.items.every(
    (item) => item.makes && item.preview.every((change) => KEPT_CLOSED.has(change.table)),
  )

/** As a whole value, never as part of a text. */
function names(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === 'string') return ids.has(value)
  if (Array.isArray(value)) return value.some((entry) => names(entry, ids))
  if (value && typeof value === 'object') return Object.values(value).some((v) => names(v, ids))
  return false
}

/** Later items whose params name an id they, or one of them, make. */
function dependentsOf(proposal: ProposalRow, itemIds: ReadonlySet<string>): ProposalItem[] {
  const made = new Set<string>()
  const found: ProposalItem[] = []
  for (const item of proposal.items) {
    const chosen = itemIds.has(item.itemId)
    if (!chosen && (made.size === 0 || !names(item.params, made))) continue
    if (!chosen) found.push(item)
    for (const id of makesOf(item)) made.add(id)
  }
  return found
}

function addValues(value: unknown, into: Set<string>) {
  if (typeof value === 'string') into.add(value)
  else if (value && typeof value === 'object')
    for (const entry of Object.values(value)) addValues(entry, into)
}

function requirementsOf(proposal: ProposalRow, itemIds: ReadonlySet<string>): ProposalItem[] {
  const named = new Set<string>()
  const found: ProposalItem[] = []
  for (const item of proposal.items.toReversed()) {
    const chosen = itemIds.has(item.itemId)
    if (!chosen && !makesOf(item).some((id) => named.has(id))) continue
    if (!chosen) found.unshift(item)
    addValues(item.params, named)
  }
  return found
}

function itemStatusCommand(status: 'accepted' | 'rejected') {
  return async (
    { proposalId, itemId, itemIds }: z.output<typeof itemRefs>,
    ctx: CommandContext,
  ) => {
    // A repeat changes nothing, even once the proposal is applied or discarded.
    const stored = await requireProposal(ctx, proposalId, false)
    const chosen = new Set(itemIds ?? [itemId!])
    const known = new Map(stored.items.map((item) => [item.itemId, item]))
    for (const id of chosen) if (!known.has(id)) requireItem(stored, id)
    if ([...chosen].every((id) => known.get(id)!.status === status)) return
    const proposal = await requireProposal(ctx, proposalId)
    // Left out, what builds on it goes with it; included, what it builds on comes back with it:
    // the included items always apply together.
    const linked =
      status === 'rejected' ? dependentsOf(proposal, chosen) : requirementsOf(proposal, chosen)
    const changed = new Set([...chosen, ...linked.map((other) => other.itemId)])
    await ctx.store.put('proposals', {
      ...proposal,
      items: proposal.items.map((other) =>
        changed.has(other.itemId) ? { ...other, status } : other,
      ),
    })
  }
}

function editedParams(params: JsonValue, patch: Record<string, JsonValue>): JsonValue {
  return { ...(params as Record<string, JsonValue>), ...patch }
}

const itemRef = z.object({ proposalId: entityId, itemId: entityId })

const itemRefs = z
  .object({
    proposalId: entityId,
    itemId: entityId.optional(),
    itemIds: z.array(entityId).min(1).optional(),
  })
  .refine((p) => (p.itemId === undefined) !== (p.itemIds === undefined), {
    message: 'Name one change (itemId) or several (itemIds): one of the two',
  })

const proposalItemAccept = defineCommand({
  id: 'proposal.item.accept',
  title: 'Include change',
  schema: itemRefs,
  writes: true,
  undo: false,
  ai: 'never',
  execute: itemStatusCommand('accepted'),
})

const proposalItemReject = defineCommand({
  id: 'proposal.item.reject',
  title: 'Exclude change',
  schema: itemRefs,
  writes: true,
  undo: false,
  ai: 'never',
  execute: itemStatusCommand('rejected'),
})

const proposalItemUpdate = defineCommand({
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
    const command = ctx.commands.get(item.commandId)
    const edited = editedParams(item.params, patch)
    const params =
      command && takesFiles(command) ? carrying(edited, filesOf(proposal.items)) : edited
    if (sameJson(params, item.params)) return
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
    // Later items name the ids it makes: an edit keeps them.
    const kept = makesOf(item).filter((id) => names(item.params, new Set([id])))
    if (kept.some((id) => !names(params, new Set([id])))) {
      throw new CommandError('invalidParams', "The id of what this change creates can't be edited")
    }
    // Its stored dry run no longer holds; a pending proposal's previews are computed as it's read.
    await withItem(ctx, proposal, itemId, (current) => ({ ...current, params, preview: [] }))
  },
})

function withChange(
  read: ReadTables,
  change: {
    decks: Map<string, DeckRow>
    presets: Map<string, PresetRow>
    settings: Record<string, JsonValue>
  },
): ReadTables {
  const rows = (table: TableName): Map<string, unknown> | null =>
    table === 'decks'
      ? change.decks
      : table === 'presets'
        ? change.presets
        : table === 'settings'
          ? new Map(Object.entries(change.settings).map(([id, value]) => [id, { id, value }]))
          : null
  return {
    ...read,
    get: async (table, id) => (rows(table)?.get(id) as never) ?? read.get(table, id),
    getMany: async (table, ids) => {
      const found = await read.getMany(table, ids)
      const laid = rows(table)
      return laid ? ids.map((id, i) => (laid.get(id) as never) ?? found[i]) : found
    },
    all: async (table) => {
      const laid = rows(table)
      const found = await read.all(table)
      if (!laid) return found
      const ids = new Set(found.map((row) => (row as { id: string }).id))
      return [
        ...found.map((row) => (laid.get((row as { id: string }).id) as never) ?? row),
        ...[...laid].filter(([id]) => !ids.has(id)).map(([, row]) => row as never),
      ]
    },
  }
}

const proposalApply = defineCommand({
  id: 'proposal.apply',
  // The AI or MCP client that made it learns at once (a sync), never building on one dealt with.
  effects: ['syncAfter'],
  title: 'Apply changes',
  schema: z.object({ proposalId: entityId }),
  writes: true,
  ai: 'never',
  // Checked before the transaction like a direct call's (nested runs don't).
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
  // Each item read as those before it leave things: what applying recalculates, which the
  // interface asks about first when it's many.
  async reschedules({ proposalId }, read, commands) {
    const proposal = await read.get('proposals', proposalId)
    const change = {
      decks: new Map<string, DeckRow>(),
      presets: new Map<string, PresetRow>(),
      settings: {} as Record<string, JsonValue>,
    }
    if (proposal?.status !== 'pending') return {}
    for (const item of proposal.items.filter((i) => i.status === 'accepted')) {
      const command = commands.get(item.commandId)
      if (!command?.reschedules) continue
      let params: unknown
      try {
        params = validateParams(command, item.params)
      } catch (error) {
        // Invalid params: applying it says why.
        if (!(error instanceof CommandError)) throw error
        continue
      }
      const next = await command.reschedules(params, withChange(read, change), commands)
      for (const deck of next.decks ?? []) change.decks.set(deck.id, deck)
      for (const preset of next.presets ?? []) change.presets.set(preset.id, preset)
      Object.assign(change.settings, next.settings)
    }
    return {
      decks: [...change.decks.values()],
      presets: [...change.presets.values()],
      settings: change.settings,
    }
  },
  async execute({ proposalId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    const results: { itemId: string; commandId: string; result: unknown }[] = []
    // Applying again changes nothing; a discarded proposal can't be applied.
    if (proposal.status === 'applied') return { applied: 0, results }
    if (proposal.status === 'discarded') {
      throw new CommandError('failed', `Proposal ${proposalId} was discarded`)
    }
    // All or nothing: a failing item fails the whole apply. Later items follow ids an earlier
    // create resolved differently (a deck that already existed).
    const redirects = new Map<string, string>()
    for (const item of proposal.items.filter((i) => i.status === 'accepted')) {
      // Items come from synced data: check each is still something the AI may propose.
      const command = ctx.commands.get(item.commandId)
      if (command && command.ai !== 'propose') {
        throw new CommandError('failed', `${item.commandId} can't be applied from a proposal`)
      }
      const params = redirectIds(item.params, redirects)
      if (!command || !takesParams(command, params)) {
        throw new CommandError(
          'newerVersion',
          `${item.commandId} was proposed by a newer version of Keiko: update to apply it`,
        )
      }
      const result = await ctx.execute(item.commandId, params, { proposalId })
      for (const [from, to] of returnedIdRedirects(params, result)) redirects.set(from, to)
      results.push({ itemId: item.itemId, commandId: item.commandId, result: result ?? null })
    }
    const applied = await requireProposal(ctx, proposalId)
    await ctx.store.put('proposals', {
      ...closing(applied),
      status: 'applied',
      closedAt: ctx.clock.now(),
    })
    return { applied: results.length, results }
  },
})

const proposalDiscard = defineCommand({
  id: 'proposal.discard',
  effects: ['syncAfter'],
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
      ...closing(proposal),
      status: 'discarded',
      closedAt: ctx.clock.now(),
    })
  },
})

const proposalWithdraw = defineCommand({
  id: 'proposal.withdraw',
  title: 'Withdraw proposal',
  schema: z.object({ proposalId: entityId }),
  writes: true,
  undo: false,
  // The AI or MCP client takes back its own proposal at once: it never touches the library.
  ai: 'run',
  async execute({ proposalId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    if (ctx.actor === 'ai' || ctx.actor === 'mcp') {
      if (proposal.source.actor !== ctx.actor) {
        throw new CommandError('forbidden', `Proposal ${proposalId} isn't yours to withdraw`)
      }
    }
    if (proposal.status === 'discarded') return { withdrawn: proposalId }
    if (proposal.status === 'applied') {
      throw new CommandError('failed', `Proposal ${proposalId} was already applied`)
    }
    await ctx.store.put('proposals', {
      ...closing(proposal),
      status: 'discarded',
      closedAt: ctx.clock.now(),
      withdrawn: true,
    })
    return { withdrawn: proposalId }
  },
})

const proposalItemWithdraw = defineCommand({
  id: 'proposal.item.withdraw',
  title: 'Withdraw proposed change',
  schema: itemRef
    .extend({ lastItemId: entityId.optional() })
    .describe(
      'Takes back one change (itemId), or a whole batch: its first item as itemId (an upload’s firstItemId) and its last as lastItemId.',
    ),
  writes: true,
  undo: false,
  // The AI or MCP client takes back one change of its own pending proposal: never the library.
  ai: 'run',
  async execute({ proposalId, itemId, lastItemId = itemId }, ctx) {
    const proposal = await requireProposal(ctx, proposalId, false)
    if ((ctx.actor === 'ai' || ctx.actor === 'mcp') && proposal.source.actor !== ctx.actor) {
      throw new CommandError('forbidden', `Proposal ${proposalId} isn't yours to change`)
    }
    // Already gone, or the proposal closed by withdrawing its last change: nothing to do.
    const at = (id: string) => proposal.items.findIndex((item) => item.itemId === id)
    const [first, last] = [at(itemId), at(lastItemId)]
    if (first < 0 || last < 0) {
      if (proposal.status === 'discarded') return
      requireItem(proposal, first < 0 ? itemId : lastItemId)
    }
    if (proposal.status !== 'pending') {
      throw new CommandError('failed', `Proposal ${proposalId} is already ${proposal.status}`)
    }
    // A later change naming what this one creates would no longer apply.
    if (last < first) {
      throw new CommandError('invalidParams', 'lastItemId comes before itemId in the proposal')
    }
    const chosen = new Set(proposal.items.slice(first, last + 1).map((item) => item.itemId))
    const [builds] = dependentsOf(proposal, chosen)
    if (builds) {
      throw new CommandError(
        'failed',
        `Item ${builds.itemId} (${builds.commandId}) builds on it: withdraw that one first, or the whole proposal`,
      )
    }
    const items = proposal.items.filter((other) => !chosen.has(other.itemId))
    await ctx.store.put('proposals', {
      ...proposal,
      items,
      ...(items.length === 0
        ? { status: 'discarded' as const, closedAt: ctx.clock.now(), withdrawn: true }
        : {}),
    })
    return {
      withdrawn: lastItemId === itemId ? itemId : chosen.size,
      remaining: items.length,
      ...(items.length === 0 ? { proposalWithdrawn: true } : {}),
    }
  },
})

const ITEM_CARDS = { first: 5, page: 50 }

/** A reposition's are in its new order. */
function namedIds(item: ProposalItem): { key: 'cardIds' | 'noteIds'; ids: string[] } | null {
  const params = item.params as Record<string, unknown> | null
  for (const key of ['cardIds', 'noteIds'] as const) {
    const ids = params?.[key]
    if (Array.isArray(ids)) return { key, ids: ids.filter((id) => typeof id === 'string') }
  }
  return null
}

export function heldBy(item: ProposalItem, params: unknown): string | undefined {
  const named = namedIds(item)
  if (!named || (params && typeof params === 'object' && named.key in params)) return undefined
  const { length } = named.ids
  const noun = named.key === 'cardIds' ? 'card' : 'note'
  return `It holds ${length.toLocaleString('en')} ${noun}${length === 1 ? '' : 's'}.`
}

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

const ITEMS_PAGE = { ai: 20, mcp: 50 } as const
const MAX_ITEMS = 200
const BRIEF_TEXT = 80

const namesNote = (value: string) => markedText(value.replaceAll(/!\[[^\]]*\]\([^)]*\)/g, ''))

function noteTextOf({ params, preview }: ProposalItem): string | undefined {
  const { noteId } = (params ?? {}) as { noteId?: string }
  const note = preview.find(({ table, id }) => table === 'notes' && id === noteId)?.after
  const values = Object.values((note as { fields?: Record<string, string> } | null)?.fields ?? {})
  return values.find(namesNote) ?? values.find((value) => value.trim() !== '')
}

function brief({ params }: ProposalItem, noteText: string | undefined) {
  const { noteId, name, fields } = (params ?? {}) as {
    noteId?: string
    name?: string
    fields?: unknown
  }
  const written =
    fields && typeof fields === 'object' && !Array.isArray(fields) ? Object.values(fields) : []
  const text =
    name ?? noteText ?? written.find((value) => typeof value === 'string' && value.trim() !== '')
  return {
    ...(noteId ? { noteId } : {}),
    ...(typeof text === 'string' ? { text: clip(text, BRIEF_TEXT) } : {}),
  }
}

const proposalGet = defineQuery({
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
      .describe(
        "The reply's nextCursor, for the proposal's next changes; with itemId, the item's, for its next cards.",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_ITEMS)
      .optional()
      .describe('How many changes a page holds.'),
    brief: z
      .boolean()
      .optional()
      .describe(
        "One line a change: its id, command and status, and the note's id and first text. To find a card, card_search with proposalId.",
      ),
  }),
  async run({ proposalId, itemId, cursor, limit, brief: short = false }, ctx) {
    const proposal = await ctx.store.get('proposals', proposalId)
    if (!proposal) throw new CommandError('notFound', `No proposal ${proposalId}`)
    if (itemId && !proposal.items.some((item) => item.itemId === itemId)) {
      throw new CommandError('notFound', `No item ${itemId} in proposal ${proposalId}`)
    }
    const drafts = (await currentItems(ctx, proposal)).map((item) => {
      const writes: Record<string, number> = {}
      for (const change of item.preview) writes[change.table] = (writes[change.table] ?? 0) + 1
      const noteText = short ? noteTextOf(item) : undefined
      return {
        itemId: item.itemId,
        writes,
        error: item.error,
        ...(noteText === undefined ? {} : { noteText }),
      }
    })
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
      const frontOf = async (card: CardRow | null | undefined): Promise<CardFront> => {
        const front = card && !card.deleted ? (await contentOf(card)).front : ''
        return { front: readable(front, LIST_TEXT), marked: faceText(front, LIST_TEXT) }
      }
      // A retag names notes: each shows its first card's question.
      const listed =
        named.key === 'cardIds'
          ? await Promise.all(
              (await ctx.store.getMany('cards', page)).map(async (card, i) => ({
                cardId: page[i]!,
                ...(await frontOf(card)),
              })),
            )
          : await Promise.all(
              (await ctx.store.whereMany('cards', 'noteId', page)).map(async (noteCards, i) => ({
                noteId: page[i]!,
                ...(await frontOf(
                  noteCards
                    .filter((card) => !card.deleted)
                    .toSorted((a, b) => a.createdPosition - b.createdPosition)[0],
                )),
              })),
            )
      cards.push({
        itemId: item.itemId,
        total: named.ids.length,
        cards: listed,
        nextCursor: from + size < named.ids.length ? String(from + size) : null,
      })
    }
    return {
      ...proposal,
      drafts,
      cards,
      only: itemId ?? null,
      from: itemId ? 0 : offset,
      size: limit ?? null,
      short,
    }
  },
  /** Never the rows it writes, which hold every card twice. */
  forAi: ({ items, drafts, cards, only, from, size, short, ...proposal }, actor) => ({
    id: proposal.id,
    status: proposal.status,
    source: proposal.source,
    createdAt: proposal.createdAt,
    closedAt: proposal.closedAt,
    withdrawn: proposal.withdrawn,
    total: items.length,
    ...(only === null && from + (size ?? ITEMS_PAGE[actor]) < items.length
      ? { nextCursor: String(from + (size ?? ITEMS_PAGE[actor])) }
      : {}),
    items: (only === null
      ? items.slice(from, from + (size ?? ITEMS_PAGE[actor]))
      : items.filter((item) => item.itemId === only)
    ).map((item) => {
      const draft = drafts.find((d) => d.itemId === item.itemId)
      const listed = cards.find((c) => c.itemId === item.itemId)
      const status = item.status === 'accepted' ? 'included' : 'excluded'
      if (short)
        return {
          itemId: item.itemId,
          commandId: item.commandId,
          status,
          ...brief(item, draft?.noteText),
          ...(draft?.error ? { fails: draft.error } : {}),
        }
      return {
        itemId: item.itemId,
        commandId: item.commandId,
        status,
        // Its cards (or notes) are listed, with how many it names: not again in its params.
        params: shortParams(
          listed
            ? (Object.fromEntries(
                Object.entries(item.params as object).filter(
                  ([key]) => key !== (namedIds(item)?.key ?? 'cardIds'),
                ),
              ) as JsonValue)
            : item.params,
        ),
        writes: draft?.writes ?? {},
        ...(draft?.error ? { fails: draft.error } : {}),
        ...(listed
          ? {
              cards: {
                ...listed,
                cards: listed.cards.map(({ marked, ...card }) => ({ ...card, front: marked })),
              },
            }
          : {}),
      }
    }),
  }),
})

const LISTED_NAMES = 5

function madeBy(items: readonly ProposalItem[]) {
  const names = (commandId: string) =>
    items.flatMap((item) => {
      const { name, parentId } = item.params as { name?: unknown; parentId?: unknown }
      return item.commandId === commandId && !parentId && typeof name === 'string' ? [name] : []
    })
  const newDecks = names('deck.create').slice(0, LISTED_NAMES)
  const newNoteTypes = names('noteType.create').slice(0, LISTED_NAMES)
  const notes = items.filter((item) => item.commandId === 'note.create').length
  return {
    ...(newDecks.length > 0 ? { newDecks } : {}),
    ...(newNoteTypes.length > 0 ? { newNoteTypes } : {}),
    ...(notes > 0 ? { notes } : {}),
  }
}

const proposalList = defineQuery({
  id: 'proposal.list',
  title: 'Pending proposals',
  schema: z.object({
    status: z.enum(['pending', 'applied', 'discarded']).optional(),
    ...pageParams('proposals, the newest first'),
  }),
  async run(params, ctx) {
    const { status = 'pending' } = params
    const rows = (await ctx.store.all('proposals'))
      .filter((proposal) => proposal.status === status)
      .map(({ items, ...proposal }) => ({
        ...proposal,
        items: items.length,
        accepted: items.filter((item) => item.status === 'accepted').length,
        ...madeBy(items),
      }))
    const sorted = rows.toSorted((a, b) => b.createdAt - a.createdAt || compareIds(a.id, b.id))
    if (!asksPage(params)) return sorted
    const { rows: page, paging } = pageOf(sorted, params)
    return asPage('proposals', page, paging)
  },
})

export const commands = [
  proposalItemAccept,
  proposalItemReject,
  proposalItemUpdate,
  proposalApply,
  proposalDiscard,
  proposalWithdraw,
  proposalItemWithdraw,
] as const

export const queries = [proposalGet, proposalList] as const
