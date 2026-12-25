import type { AgentTools, Tool, ToolOutcome, ToolResultInfo } from '@keiko/ai'
import { isSynced, type SyncedTable, type TableName } from '@keiko/core'
import { z } from 'zod'
import type { Bus } from '../bus.ts'
import { CommandError } from '../errors.ts'
import { commands, queries } from '../registry.ts'
import { isPage } from '../paging.ts'
import { compactForAi, fitForAi, type ReadOn } from './views.ts'

/**
 * Past it, the model is told to narrow its call. The in-app assistant runs on the user's API key
 * and resends every result with each later request: it reads less. An MCP client brings its own
 * model, and a cut costs it data it can't always get by narrowing.
 */
const MAX_RESULT = { ai: 20_000, mcp: 100_000 } as const

/** Providers allow letters, digits, `_` and `-` in tool names. */
const toolName = (id: string) => id.replaceAll('.', '_')

interface Entry {
  id: string
  kind: 'query' | 'proposed' | 'direct'
  /** A model sends `{}` to one that doesn't. */
  takesParams: boolean
  readOn: ReadOn
  tool: Tool
}

/** Params that page, order or add to a list, or pick a subtree, rather than narrow it. */
const PAGING_KEYS = new Set(['limit', 'cursor', 'rootId', 'sort', 'today', 'topLevel'])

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

const views = new Map(
  queries.flatMap((query) => (query.forAi ? [[query.id, query.forAi] as const] : [])),
)
const answers = new Map(
  commands.flatMap((command) =>
    command.forAi ? [[command.id, command.forAi as (result: unknown) => unknown] as const] : [],
  ),
)
const forModel = <T extends { result?: unknown }>(id: string, outcome: T): T => {
  const view = answers.get(id)
  return view && outcome.result !== undefined
    ? { ...outcome, result: view(outcome.result) }
    : outcome
}
const proposalOf = (outcome: {
  proposalId: string
  itemId: string
  items?: number
  lastItemId?: string
}) =>
  outcome.items && outcome.items > 1
    ? `proposal ${outcome.proposalId}, ${outcome.items} changes, from itemId ${outcome.itemId} to lastItemId ${outcome.lastItemId}`
    : `proposal ${outcome.proposalId}, item ${outcome.itemId}`
const closedAs = {
  applied: 'the user has applied it',
  discarded: 'the user rejected it',
  withdrawn: 'you withdrew it',
} as const
const alreadyClosed = (outcome: {
  proposalId: string
  itemId: string
  items?: number
  lastItemId?: string
  closed: keyof typeof closedAs
}) =>
  `Already proposed (${proposalOf(outcome)}), and ${closedAs[outcome.closed]}: nothing new was proposed.${outcome.closed === 'applied' ? '' : ' To propose it again, call with another id.'}`

const citing = new Map(
  queries.flatMap((query) => (query.cites ? [[query.id, query.cites] as const] : [])),
)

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
      // The id is the tool's name already; a schema's own description says how the command is meant
      // to be used.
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
  const { properties } = json
  if (!properties) return json
  return {
    ...json,
    properties: Object.fromEntries(
      Object.entries(properties).filter(
        ([, property]) => (property as { internal?: boolean }).internal !== true,
      ),
    ),
  }
}

const cut = (result: unknown, actor: 'ai' | 'mcp', readOn?: ReadOn) =>
  fitForAi(compactForAi(result), MAX_RESULT[actor], readOn)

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
    content: cut(view ? view(result, actor) : result, actor, entry.readOn),
    info: {
      kind: 'read',
      ...(Array.isArray(result) ? { count: result.length } : {}),
      ...(isPage(result) ? { count: Object.values(result).find(Array.isArray)?.length ?? 0 } : {}),
      ...(material ? { material: { id: material.materialId, title: material.title } } : {}),
    },
  }
}

/** Also what it returns as it will on applying (a create's new id), for later changes to name. */
const found = (outcome: { summary?: string; result?: unknown }) =>
  `${outcome.summary ? ` ${outcome.summary}` : ''}${
    outcome.result !== undefined && outcome.result !== null
      ? ` It returns ${JSON.stringify(outcome.result)}.`
      : ''
  }`

function refused(error: unknown): ToolOutcome {
  if (!(error instanceof CommandError)) throw error
  const tools = new Map(registryTools().map((entry) => [entry.id, entry.tool.name]))
  const issues = error.issues.length > 0 ? `\n${error.issues.join('\n')}` : ''
  const content = `Refused (${error.code}): ${error.message}${issues}`
  return {
    content: content.replace(/[a-zA-Z]+(?:\.[a-zA-Z]+)+/g, (id) => tools.get(id) ?? id),
    error: true,
  }
}

/** `propose` commands become items of one proposal per answer; the others run. */
export function agentTools(
  bus: Bus,
  options: {
    actor?: 'ai' | 'mcp'
    chatId?: string
    include?: (id: string, kind: Entry['kind']) => boolean
    proposalId?: string
    task?: string
    core?: readonly string[]
  } = {},
): AgentTools & { proposalId(): string | null } {
  const actor = options.actor ?? 'ai'
  const offered = registryTools().filter((entry) => options.include?.(entry.id, entry.kind) ?? true)
  const byName = new Map(offered.map((entry) => [entry.tool.name, entry]))
  let proposalId: string | null = options.proposalId ?? null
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
        const outcome = forModel(
          entry.id,
          await bus.call(actor, entry.id, input, {
            // The answer's proposal, while it's pending: once closed by any route, the next change
            // starts another.
            ...(proposalId ? { proposalId, startIfClosed: true } : {}),
            ...(options.chatId ? { chatId: options.chatId } : {}),
            ...(options.task ? { task: options.task } : {}),
            requestId: call.id,
          }),
        )
        if (outcome.status === 'done')
          return { content: cut(outcome.result, actor), info: { kind: 'applied' } }
        // The answer's calls never ask for a dry run.
        if (outcome.status === 'checked')
          return { content: 'Checked, not proposed.', info: { kind: 'checked' } }
        if (outcome.closed)
          return {
            content: `${alreadyClosed({ ...outcome, closed: outcome.closed })}${found(outcome)}`,
            info: { kind: 'checked' },
          }
        proposalId = outcome.proposalId
        proposed = true
        return {
          content: `Proposed to the user for review (${proposalOf(outcome)}); not applied yet.${found(outcome)} Later changes in this answer can build on it, and go into the same proposal.`,
          info: {
            kind: 'proposed',
            proposalId: outcome.proposalId,
            itemId: outcome.itemId,
          },
        }
      } catch (error) {
        return refused(error)
      }
    },
  }
}

export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** A proposed change writes nothing until the user applies it. */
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
 * Null for the bookkeeping a change makes along the way. Every synced table is named here, so a new
 * one is a choice made, not a change left out.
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
    "True to check the change without proposing it. It runs the same checks as proposing: the reply says what it would find (a query's cards and notes) and touch, and nothing is stored.",
}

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

type CallOutcome = Awaited<ReturnType<Bus['call']>>
type CallOptions = NonNullable<Parameters<Bus['call']>[3]>

export type McpCallOptions = Pick<CallOptions, 'files' | 'sent' | 'dryRun' | 'requestId'>

export interface McpOutcome extends ToolOutcome {
  outcome?: CallOutcome
  refusal?: { code: string; message: string; issues: readonly string[] }
}

/** A change joins the pending proposal it names (`proposalId`), or starts one. */
export function mcpTools(
  options: {
    include?: (id: string, kind: Entry['kind']) => boolean
  } = {},
): {
  definitions: McpTool[]
  run(
    bus: Bus,
    name: string,
    input: unknown,
    client?: string,
    own?: McpCallOptions,
  ): Promise<McpOutcome>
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
    async run(bus, name, input, client, own = {}) {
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
        const raw = await bus.call('mcp', entry.id, entry.takesParams ? params : undefined, {
          ...(proposalId ? { proposalId } : {}),
          ...(client ? { client } : {}),
          // Kept apart from the AI's tool-call ids and other clients' ids.
          ...(retryId ? { requestId: `mcp:${client ?? ''}:${retryId}` } : {}),
          ...(dryRun === true ? { dryRun: true } : {}),
          ...own,
        })
        const outcome = forModel(entry.id, raw)
        if (outcome.status === 'checked')
          return {
            outcome: raw,
            content: `Checked, not proposed: it would change ${changeCount(outcome.changes)}.${found(outcome)}`,
          }
        if (outcome.status === 'done') return { content: cut(outcome.result, 'mcp') }
        if (outcome.closed)
          return {
            outcome: raw,
            content: `${alreadyClosed({ ...outcome, closed: outcome.closed })}${found(outcome)}`,
          }
        return {
          outcome: raw,
          content: `Proposed to the user for review (${proposalOf(outcome)}); not applied until they accept it.${found(outcome)} Pass ${PROPOSAL_PARAM} ${outcome.proposalId} with later changes that belong with it or build on it.`,
        }
      } catch (error) {
        return {
          ...refused(error),
          ...(error instanceof CommandError
            ? { refusal: { code: error.code, message: error.message, issues: error.issues } }
            : {}),
        }
      }
    },
  }
}
