import type { AgentTools, Tool, ToolOutcome, ToolResultInfo } from '@keiko/ai'
import { isSynced, type SyncedTable, type TableName } from '@keiko/core'
import { z } from 'zod'
import type { Bus } from '../bus.ts'
import { CommandError } from '../errors.ts'
import { commands, queries } from '../registry.ts'
import { isPage } from '../paging.ts'
import { compactForAi, fitForAi, type ReadOn } from './views.ts'

/**
 * The most of a tool's result the model reads; past it, it's told to narrow its call. The in-app
 * assistant runs on the user's API key, every result sent again with each later request of the
 * chat: it reads less. An MCP client brings its own model and subscription, and a cut costs it
 * data it can't always get by narrowing (owner's choice, 2026-10-20).
 */
const MAX_RESULT = { ai: 20_000, mcp: 100_000 } as const

/** Providers allow letters, digits, `_` and `-` in tool names: `note.create` is `note_create`. */
export const toolName = (id: string) => id.replaceAll('.', '_')

interface Entry {
  id: string
  kind: 'query' | 'proposed' | 'direct'
  /** Whether it takes params: a model sends `{}` to one that doesn't. */
  takesParams: boolean
  /** The params it has to read the rest of a cut result with (`fitForAi`). */
  readOn: ReadOn
  tool: Tool
}

/** Params that page a list (paging.ts) or pick a tree's subtree, rather than narrow it. */
const PAGING_KEYS = new Set(['limit', 'cursor', 'rootId'])

/** Which params a schema has to read the rest of a cut result with. */
function readOnOf(schema: z.ZodType | undefined): ReadOn {
  const inner = schema instanceof z.ZodOptional ? (schema.unwrap() as z.ZodType) : schema
  const keys = inner instanceof z.ZodObject ? Object.keys(inner.shape) : []
  return {
    narrow: keys.some((key) => !PAGING_KEYS.has(key)),
    page: keys.includes('cursor'),
    subtree: keys.includes('rootId'),
  }
}

const descriptions = {
  query: 'Reads the library.',
  proposed: 'Proposed to the user, who accepts or rejects it: not applied by the call.',
  direct: 'Applies at once.',
}

let entries: Entry[] | undefined

/** The queries' AI views (`forAi`), by id. */
const views = new Map(
  queries.flatMap((query) => (query.forAi ? [[query.id, query.forAi] as const] : [])),
)
/** The queries whose result is material an answer cites (`cites`), by id. */
const citing = new Map(
  queries.flatMap((query) => (query.cites ? [[query.id, query.cites] as const] : [])),
)

/** Every query and command an AI or MCP may call, as tools (architecture/ai.md §4); built once. */
function registryTools(): Entry[] {
  entries ??= [
    ...queries
      .filter((query) => query.ai !== 'never')
      .map((query) => ({
        id: query.id,
        kind: 'query' as const,
        schema: query.schema,
        title: query.title,
      })),
    ...commands
      .filter((command) => command.ai !== 'never')
      .map((command) => ({
        id: command.id,
        kind: command.ai === 'propose' ? ('proposed' as const) : ('direct' as const),
        schema: command.schema,
        title: command.title,
      })),
  ].map(({ id, kind, schema, title }) => ({
    id,
    kind,
    takesParams: schema !== undefined,
    readOn: readOnOf(schema),
    tool: {
      name: toolName(id),
      // The id is the tool's name already (`note_create`); a schema's own description says how
      // the command is meant to be used (`card.reposition`'s calls stack).
      description: [`${title}.`, schema?.description, descriptions[kind]].filter(Boolean).join(' '),
      parameters: parametersOf(schema),
    },
  }))
  return entries
}

function parametersOf(schema: z.ZodType | undefined): Record<string, unknown> {
  if (!schema) return { type: 'object', properties: {}, additionalProperties: false }
  // Its description is the tool's (`registryTools`).
  const {
    $schema: _,
    description: _description,
    ...json
  } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })
  return json
}

/** A result at most `MAX_RESULT` long for `actor`, its largest lists and texts cut past it (`fitForAi`). */
const cut = (result: unknown, actor: 'ai' | 'mcp', readOn?: ReadOn) =>
  fitForAi(compactForAi(result), MAX_RESULT[actor], readOn)

/**
 * A query's result as the AI or an MCP client reads it: its view, then fitted (ai/views.ts); and
 * what it is, for the chat to show (how many items it listed, the material it was).
 */
async function readQuery(
  bus: Bus,
  entry: Entry,
  input: unknown,
  actor: 'ai' | 'mcp',
): Promise<{ content: string; info: ToolResultInfo }> {
  const query = bus.query as (id: string, params: unknown, o: object) => Promise<unknown>
  const result = await query(entry.id, entry.takesParams ? input : undefined, { actor })
  const view = views.get(entry.id)
  const material = citing.get(entry.id)?.(result)
  return {
    content: cut(view ? view(result) : result, actor, entry.readOn),
    info: {
      kind: 'read',
      ...(Array.isArray(result) ? { count: result.length } : {}),
      // A page counts its rows.
      ...(isPage(result) ? { count: Object.values(result).find(Array.isArray)?.length ?? 0 } : {}),
      ...(material ? { material: { id: material.materialId, title: material.title } } : {}),
    },
  }
}

/** What a proposed change found as it was made exact (a query's cards), as a sentence to add. */
/**
 * What a proposed change found as it was made exact, and what it returns as it will on applying
 * (a create's new id), for later changes in the proposal to name.
 */
const found = (outcome: { summary?: string; result?: unknown }) =>
  `${outcome.summary ? ` ${outcome.summary}` : ''}${
    outcome.result !== undefined && outcome.result !== null
      ? ` It returns ${JSON.stringify(outcome.result)}.`
      : ''
  }`

/** A refused call as a tool error, with its reason, for the model to fix the call. */
function refused(error: unknown): ToolOutcome {
  if (!(error instanceof CommandError)) throw error
  const issues = error.issues.length > 0 ? `\n${error.issues.join('\n')}` : ''
  return { content: `Refused (${error.code}): ${error.message}${issues}`, error: true }
}

/**
 * The library as an answer's tools, called through the bus as `actor`: queries read, `propose` commands
 * become items of one proposal per answer (`proposalId` once one is made, or the pending one given,
 * which the answer adds to), the others run. `include` narrows the tools a task offers. A refusal
 * goes back to the model as a tool error, with its reason, for it to fix the call.
 */
export function agentTools(
  bus: Bus,
  options: {
    actor?: 'ai' | 'mcp'
    chatId?: string
    /** Which tools a task offers: by id, and whether each reads, is proposed or applies. */
    include?: (id: string, kind: Entry['kind']) => boolean
    /** A pending proposal to add this answer's changes to. */
    proposalId?: string
    /** The chat's task, kept on the proposals the answer makes (`source.task`). */
    task?: string
    /** The tools loaded from the start; the others are deferred, found when needed (`Tool`). */
    core?: readonly string[]
  } = {},
): AgentTools & { proposalId(): string | null } {
  const actor = options.actor ?? 'ai'
  const offered = registryTools().filter((entry) => options.include?.(entry.id, entry.kind) ?? true)
  const byName = new Map(offered.map((entry) => [entry.tool.name, entry]))
  let proposalId: string | null = options.proposalId ?? null
  // Whether this answer proposed anything (to a proposal given, or one it made).
  let proposed = false
  return {
    definitions: offered.map((entry) =>
      options.core && !options.core.includes(entry.id)
        ? { ...entry.tool, deferred: true }
        : entry.tool,
    ),
    // The proposal the chat shows for this answer: the last it made, withdrawn or not.
    proposalId: () => (proposed ? proposalId : null),
    async run(call): Promise<ToolOutcome> {
      const entry = byName.get(call.name)
      if (!entry) return { content: `There's no tool ${call.name}.`, error: true }
      const input = entry.takesParams ? call.input : undefined
      try {
        if (entry.kind === 'query') return await readQuery(bus, entry, input, actor)
        const outcome = await bus.call(actor, entry.id, input, {
          // The answer's proposal, while it's pending: closed by any route (withdrawn whole or
          // change by change, applied, rejected), the next change starts another.
          ...(proposalId ? { proposalId, startIfClosed: true } : {}),
          ...(options.chatId ? { chatId: options.chatId } : {}),
          ...(options.task ? { task: options.task } : {}),
          requestId: call.id,
        })
        if (outcome.status === 'done')
          return { content: cut(outcome.result, actor), info: { kind: 'applied' } }
        // The answer's calls never ask for a dry run.
        if (outcome.status === 'checked')
          return { content: 'Checked, not proposed.', info: { kind: 'checked' } }
        proposalId = outcome.proposalId
        proposed = true
        return {
          content: `Proposed to the user for review (proposal ${outcome.proposalId}, item ${outcome.itemId}); not applied yet.${found(outcome)} Later changes in this answer can build on it, and go into the same proposal.`,
          info: { kind: 'proposed', proposalId: outcome.proposalId, itemId: outcome.itemId },
        }
      } catch (error) {
        return refused(error)
      }
    },
  }
}

/** A tool as an MCP client sees it (`tools/list`). */
export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** Queries only read; a proposed change writes nothing until the user applies it. */
  readOnly: boolean
}

const PROPOSAL_PARAM = 'proposalId'

const proposalParam = {
  type: 'string',
  description:
    'A pending proposal you made earlier in this work (its id from that reply): this change joins it and builds on its changes (a card in a deck it creates). Leave it out to start a new proposal.',
}

const RETRY_PARAM = 'retryId'

const retryParam = {
  type: 'string',
  description:
    "Your own id for this change, any string unique to it: calling again with the same one (after a call that failed or timed out) returns the change it already proposed, never a second one. Leave it out if you won't retry.",
}

/**
 * How a dry run names each synced table's rows; null for the bookkeeping a change makes along the
 * way (its proposal, reviews, imports' records, media rows). Every synced table is named here, so
 * a new one is a choice made, not a change left out.
 */
const changeNames: Record<SyncedTable, [string, string] | null> = {
  notes: ['note', 'notes'],
  cards: ['card', 'cards'],
  decks: ['deck', 'decks'],
  topics: ['topic', 'topics'],
  noteTypes: ['note type', 'note types'],
  presets: ['preset', 'presets'],
  materials: ['material', 'materials'],
  highlights: ['highlight', 'highlights'],
  scheduleChanges: ['schedule change', 'schedule changes'],
  settings: ['setting', 'settings'],
  reviews: null,
  proposals: null,
  imports: null,
  media: null,
}

/** What a dry run would write, as words: "1,996 notes and 1 topic" (the user's data, not counts). */
function changeCount(changes: Record<string, number>): string {
  const parts = Object.entries(changes).flatMap(([table, n]) => {
    const names = isSynced(table as TableName) ? changeNames[table as SyncedTable] : null
    return names ? [`${n.toLocaleString('en')} ${names[n === 1 ? 0 : 1]}`] : []
  })
  if (parts.length === 0) return 'nothing'
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

const DRY_RUN_PARAM = 'dryRun'

const dryRunParam = {
  type: 'boolean',
  description:
    "True to check the change without proposing it: the reply says what it would find (a query's cards and notes) and touch, and nothing is stored.",
}

/** A proposed command's parameters, with the proposal to add the change to and a retry id. */
function withProposalParam(parameters: Record<string, unknown>): Record<string, unknown> {
  const properties = (parameters['properties'] ?? {}) as Record<string, unknown>
  for (const name of [PROPOSAL_PARAM, RETRY_PARAM, DRY_RUN_PARAM]) {
    if (name in properties) throw new Error(`A command param is named ${name}`)
  }
  return {
    ...parameters,
    properties: {
      ...properties,
      [PROPOSAL_PARAM]: proposalParam,
      [RETRY_PARAM]: retryParam,
      [DRY_RUN_PARAM]: dryRunParam,
    },
  }
}

/**
 * The library as an MCP client's tools, called through the bus as `mcp`: queries read, `propose`
 * commands become proposal items. The client groups its changes: a change names the pending
 * proposal it joins (`proposalId`, from an earlier reply), or starts one. A refusal goes back as a
 * tool error, with its reason, for the client's model to fix the call.
 */
export function mcpTools(
  options: {
    /** Which tools it offers: by id, and whether each reads, is proposed or applies. */
    include?: (id: string, kind: Entry['kind']) => boolean
  } = {},
): {
  definitions: McpTool[]
  /** Runs a tool on `bus` for `client` (the name it registered with: its proposals name it). */
  run(bus: Bus, name: string, input: unknown, client?: string): Promise<ToolOutcome>
} {
  const offered = registryTools().filter((entry) => options.include?.(entry.id, entry.kind) ?? true)
  const byName = new Map(offered.map((entry) => [entry.tool.name, entry]))
  return {
    definitions: offered.map((entry) => ({
      name: entry.tool.name,
      description: entry.tool.description,
      inputSchema:
        entry.kind === 'proposed'
          ? withProposalParam(entry.tool.parameters)
          : entry.tool.parameters,
      readOnly: entry.kind === 'query',
    })),
    async run(bus, name, input, client) {
      const entry = byName.get(name)
      if (!entry) return { content: `There's no tool ${name}.`, error: true }
      try {
        if (entry.kind === 'query')
          return { content: (await readQuery(bus, entry, input, 'mcp')).content }
        if (entry.kind === 'direct') {
          const outcome = await bus.call('mcp', entry.id, entry.takesParams ? input : undefined)
          return {
            content: cut(outcome.status === 'done' ? outcome.result : null, 'mcp'),
          }
        }
        // The proposal it joins is the tool's own param (`withProposalParam`), not the command's.
        const {
          [PROPOSAL_PARAM]: proposalId,
          [RETRY_PARAM]: retryId,
          [DRY_RUN_PARAM]: dryRun,
          ...params
        } = (input ?? {}) as Record<string, unknown>
        if (proposalId !== undefined && typeof proposalId !== 'string') {
          return { content: `${PROPOSAL_PARAM} is a proposal's id, a string.`, error: true }
        }
        if (retryId !== undefined && (typeof retryId !== 'string' || retryId === '')) {
          return { content: `${RETRY_PARAM} is your id for the change, a string.`, error: true }
        }
        const outcome = await bus.call('mcp', entry.id, entry.takesParams ? params : undefined, {
          ...(proposalId ? { proposalId } : {}),
          ...(client ? { client } : {}),
          // Kept apart from the AI's tool-call ids and other clients' ids.
          ...(retryId ? { requestId: `mcp:${client ?? ''}:${retryId}` } : {}),
          ...(dryRun === true ? { dryRun: true } : {}),
        })
        if (outcome.status === 'checked')
          return {
            content: `Checked, not proposed: it would change ${changeCount(outcome.changes)}.${found(outcome)}`,
          }
        if (outcome.status === 'done') return { content: cut(outcome.result, 'mcp') }
        return {
          content: `Proposed to the user for review (proposal ${outcome.proposalId}, item ${outcome.itemId}); not applied until they accept it.${found(outcome)} Pass ${PROPOSAL_PARAM} ${outcome.proposalId} with later changes that belong with it or build on it.`,
        }
      } catch (error) {
        return refused(error)
      }
    },
  }
}
