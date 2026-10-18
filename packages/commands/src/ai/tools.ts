import type { AgentTools, Tool, ToolOutcome } from '@keiko/ai'
import { z } from 'zod'
import type { Bus } from '../bus.ts'
import { CommandError } from '../errors.ts'
import { commands, queries } from '../registry.ts'
import { compactForAi } from './views.ts'

/** The most of a tool's result the model reads; past it, it's told to narrow its call. */
const MAX_RESULT = 8000

/** Providers allow letters, digits, `_` and `-` in tool names: `note.create` is `note_create`. */
export const toolName = (id: string) => id.replaceAll('.', '_')

interface Entry {
  id: string
  kind: 'query' | 'proposed' | 'direct'
  /** Whether it takes params: a model sends `{}` to one that doesn't. */
  takesParams: boolean
  tool: Tool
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
    tool: {
      name: toolName(id),
      // The id is the tool's name already (`note_create`).
      description: `${title}. ${descriptions[kind]}`,
      parameters: parametersOf(schema),
    },
  }))
  return entries
}

function parametersOf(schema: z.ZodType | undefined): Record<string, unknown> {
  if (!schema) return { type: 'object', properties: {}, additionalProperties: false }
  const { $schema: _, ...json } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })
  return json
}

function cut(content: string): string {
  if (content.length <= MAX_RESULT) return content
  return `${content.slice(0, MAX_RESULT)}\n[Cut at ${MAX_RESULT} of ${content.length} characters: narrow the call (a filter, a limit) to read the rest.]`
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
    proposalId: () => (proposed ? proposalId : null),
    async run(call): Promise<ToolOutcome> {
      const entry = byName.get(call.name)
      if (!entry) return { content: `There's no tool ${call.name}.`, error: true }
      const input = entry.takesParams ? call.input : undefined
      try {
        if (entry.kind === 'query') {
          const query = bus.query as (id: string, params: unknown, o: object) => Promise<unknown>
          const result = await query(entry.id, input, { actor })
          // What the AI reads of it: its view, then cleaned up (ai/views.ts).
          const view = views.get(entry.id)
          const shown = compactForAi(view ? view(result) : result) ?? null
          return { content: cut(JSON.stringify(shown)) }
        }
        const outcome = await bus.call(actor, entry.id, input, {
          ...(proposalId ? { proposalId } : {}),
          ...(options.chatId ? { chatId: options.chatId } : {}),
          requestId: call.id,
        })
        if (outcome.status === 'done')
          return { content: cut(JSON.stringify(outcome.result ?? null)) }
        proposalId = outcome.proposalId
        proposed = true
        return {
          content: `Proposed to the user for review (proposal ${outcome.proposalId}, item ${outcome.itemId}); not applied yet. Later changes in this answer can build on it, and go into the same proposal.`,
        }
      } catch (error) {
        if (!(error instanceof CommandError)) throw error
        const issues = error.issues.length > 0 ? `\n${error.issues.join('\n')}` : ''
        return { content: `Refused (${error.code}): ${error.message}${issues}`, error: true }
      }
    },
  }
}
