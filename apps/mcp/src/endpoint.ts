import { WRITING_RULES } from '@keiko/ai'
import { isUnnamed, mcpTools, queries, type SignedInAccount } from '@keiko/commands'
import {
  createMcpHandler,
  McpServer,
  type StandardSchemaWithJSON,
} from '@modelcontextprotocol/server'
import type { McpLibraries } from './libraries.ts'

/** A tool call slower than this is logged, with where its time went. */
const SLOW_MS = 5_000

/** One line for a slow tool call: waiting for the library, sync, the tool, sync after. */
function logSlow(tool: string, started: number, marks: readonly number[]) {
  const total = Date.now() - started
  if (total < SLOW_MS) return
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`
  const [open = started, synced = open, ran = synced, after = ran] = marks
  console.log(
    `MCP ${tool} took ${seconds(total)}: library ${seconds(open - started)}, sync ${seconds(synced - open)}, tool ${seconds(ran - synced)}, sync after ${seconds(after - ran)}`,
  )
}

/** Who an MCP request is from, as its access token says (`identify`). */
export interface McpCaller {
  /** The account it's allowed into, as the server knows it (a passkey-only one has no email). */
  account: SignedInAccount
  /** The client's name, as it registered ("Claude"): its proposals say where they came from. */
  client: string | null
}

/** Whose account it is, as the client is told: an unnamed passkey account is just the user's. */
const ownerOf = (account: SignedInAccount) =>
  isUnnamed(account)
    ? "the user's Keiko account"
    : `the Keiko account of ${account.name}${account.email ? ` (${account.email})` : ''}`

/**
 * What MCP clients are told about Keiko, once per session: whose library it is, that the tools
 * are the way to it, and how reads and proposals work.
 */
export const instructionsFor = (
  account: SignedInAccount,
) => `Keiko is the user's spaced-repetition library: flashcards that Keiko schedules (FSRS), in decks and in topics (tags), with reference material (notes and documents) attached to topics, and the user's review history and stats.

This connection is to ${ownerOf(account)}: every tool reads and proposes in that account's library (account_get says so too).

- These tools are the only way to the user's Keiko: everything in their library is reachable through them. Never look for it elsewhere (files, databases, servers, containers, Keiko's source code), even when you can.
- The queries read the library: use them to find what you need instead of guessing, and to check a card, deck or topic before you refer to it.
- Counts are of cards unless said (deck_list's too): a note can make several. A deck's notes come from deck_get (notes) or card_count with notes: true; card_search with notes: true lists one card per note.
- Due means in the reviews, as in Anki: suspended and buried cards are never due, whatever their scheduled date says, and is:due and prop:due leave them out. A buried card comes back the next study day.
- A deck's figures include its subdecks, as in Anki (deck_list, deck_get, stats_byDeck_get, topic_list with a deckId, deck: in a search). deck_list's new, learning and due (review cards) are what's there whatever today's limits, suspended cards left out; review_queue_get gives what today's limits let a session hold.
- Lists that grow with the library read a page at a time: deck_list, topic_tree_get, topic_list, topic_unused_list, stats_byDeck_get, stats_byTopic_get, proposal_list and review_session_list take limit (50 is a good page), then cursor: the nextCursor the page before gave, with the same other params (null on the last page); total counts every row. A tree pages by its top-level decks or topics, each whole with its subtree, and rootId reads one subtree alone. Without limit or cursor a list comes whole (review_session_list: the 20 most recent), cut when it's too long, and the cut says so.
- In stats, again counts Again answers (learning steps included, cramming not); lapses counts Again on cards in review, the scheduler's lapses; mature is a number of cards, matureShare a share from 0 to 1.
- Every command that changes something (cards, notes, decks, topics, material, settings) is not applied: each call becomes a proposed change the user reviews in Keiko and accepts or rejects. Tell the user what you proposed; don't present it as done.
- Changes that belong together go into one proposal: pass the proposalId your first proposed change returned to the next ones. They build on each other: to propose a deck and cards in it, choose the deck's id when you propose it, use that id for the cards, and propose them into the same proposal. A proposal the user has applied or rejected takes no more changes: start a new one. When the user no longer wants a change you proposed, withdraw its proposal (proposal_withdraw) rather than leaving it for them to reject.
- When a tool refuses a call, read the reason, fix the call and try again.
- Dates and study days follow the time zone the user set for connected apps (UTC when unset).

${WRITING_RULES}`

/**
 * A tool's input schema for the SDK: the command's JSON Schema as it is, with no check of its own.
 * The bus validates the call against the command's schema, and its refusal goes back to the model.
 */
function asIs(json: Record<string, unknown>): StandardSchemaWithJSON<Record<string, unknown>> {
  return {
    '~standard': {
      version: 1,
      vendor: 'keiko',
      validate: (value) => ({ value: (value ?? {}) as Record<string, unknown> }),
      jsonSchema: { input: () => json, output: () => json },
    },
  }
}

/** Queries left out: those reading the chats, the in-app assistant's, kept outside the library. */
const leftOut = new Set(
  queries.filter((query) => query.sources?.includes('chats')).map((query) => query.id),
)
const include = (id: string) => !leftOut.has(id)

/**
 * The MCP endpoint (Streamable HTTP, stateless): `identify` reads the request's access token, or
 * answers it (a challenge to sign in); each tool call syncs the caller's library, runs, and pushes
 * what it proposed.
 */
export function createMcpEndpoint(options: {
  libraries: McpLibraries
  identify(request: Request): Promise<McpCaller | Response>
  version?: string
}) {
  const { libraries } = options
  // The same tools for everyone; a call runs on the caller's library.
  const tools = mcpTools({ include })

  function serverFor(caller: McpCaller) {
    const server = new McpServer(
      { name: 'keiko', title: 'Keiko', version: options.version ?? '1.0.0' },
      { instructions: instructionsFor(caller.account) },
    )
    for (const tool of tools.definitions) {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: asIs(tool.inputSchema),
          annotations: {
            readOnlyHint: tool.readOnly,
            destructiveHint: false,
            idempotentHint: tool.readOnly,
            openWorldHint: false,
          },
        },
        async (input) => {
          const started = Date.now()
          // When each step ended: the library open (and its turn), sync, the tool, sync again.
          const marks: number[] = []
          const outcome = await libraries
            .use(caller.account.userId, async (library) => {
              marks.push(Date.now())
              await library.recordAccount(caller.account)
              await library.sync()
              marks.push(Date.now())
              const bus = library.device.bus
              const result = await tools.run(bus, tool.name, input, caller.client ?? undefined)
              marks.push(Date.now())
              // What it proposed reaches the user's devices now.
              if (!tool.readOnly && !result.error) await library.sync()
              marks.push(Date.now())
              return result
            })
            .catch((error: unknown) => {
              console.error(`MCP ${tool.name} failed`, error)
              throw error
            })
          logSlow(tool.name, started, marks)
          return {
            content: [{ type: 'text' as const, text: outcome.content }],
            ...(outcome.error ? { isError: true } : {}),
          }
        },
      )
    }
    return server
  }

  const handler = createMcpHandler(
    (context) => {
      const caller = context.authInfo?.extra?.['caller'] as McpCaller | undefined
      if (!caller) throw new Error('An MCP request reached the server without its caller')
      return serverFor(caller)
    },
    { legacy: 'stateless' },
  )

  return async (request: Request): Promise<Response> => {
    const caller = await options.identify(request)
    if (caller instanceof Response) return caller
    return handler.fetch(request, {
      authInfo: { token: '', clientId: caller.client ?? '', scopes: [], extra: { caller } },
    })
  }
}
