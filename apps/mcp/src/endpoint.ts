import { WRITING_RULES } from '@keiko/ai'
import {
  isUnnamed,
  mcpTools,
  queries,
  type Bus,
  type McpCallOptions,
  type SignedInAccount,
} from '@keiko/commands'
import {
  createMcpHandler,
  McpServer,
  type StandardSchemaWithJSON,
} from '@modelcontextprotocol/server'
import { internet, type ImageNet } from './addresses.ts'
import { addressedImages, type ImageFiles, type SentImage } from './images.ts'
import { rememberedSizes } from './imageSize.ts'
import type { McpLibraries } from './libraries.ts'
import { createPreviewPage, previewCards, previewTool, type Previews } from './preview.ts'
import { BUSY, createLink, createUploads, uploadTool, type Uploads } from './upload.ts'
import { imagesParam, WRITE_NOTES, writeWithImages } from './notes.ts'

const SLOW_MS = 5_000

function logSlow(tool: string, started: number, marks: readonly number[]) {
  const total = Date.now() - started
  if (total < SLOW_MS) return
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`
  const [open = started, synced = open, ran = synced, after = ran] = marks
  console.log(
    `MCP ${tool} took ${seconds(total)}: library ${seconds(open - started)}, sync ${seconds(synced - open)}, tool ${seconds(ran - synced)}, sync after ${seconds(after - ran)}`,
  )
}

export interface McpCaller {
  account: SignedInAccount
  client: string | null
  clientId?: string
}

const shortened = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text

const ownerOf = (account: SignedInAccount) =>
  isUnnamed(account)
    ? "the user's Keiko account"
    : `the Keiko account of ${shortened(account.name, 60)}${account.email ? ` (${shortened(account.email, 80)})` : ''}`

const instructionsFor = (
  account: SignedInAccount,
) => `Keiko is the user's spaced-repetition library: flashcards that Keiko schedules (FSRS), in decks and in topics (tags), with reference material attached to topics, and the user's review history and stats.

This connection is to ${ownerOf(account)}: every tool reads and proposes in that account's library. These tools are the only way to it. Never look for it elsewhere (files, databases, servers, containers, Keiko's source code), even when you can.

Changing the library:
- Every command that changes something is not applied: it becomes a proposed change the user reviews in Keiko and accepts or rejects. Say what you proposed; don't present it as done.
- Changes that belong together go into one proposal: pass the proposalId your first change returned to the next ones. They build on each other: to propose a deck and its cards, choose the deck's id, use it for the cards, and propose them into the same proposal. One the user has applied or rejected takes no more changes: start another. Withdraw a proposal the user no longer wants (proposal_withdraw).
- To revise what is still pending, never start over: send only what changes, with the same proposalId. Its notes, note types and images are there to correct and use as if applied: noteType_field_add and noteType_update for the cards' look, then note_batch_write or an upload with each noteId and the fields that change. The user sees the result, not each step.
- More than a few notes, new or corrected, go in one call: note_batch_write takes hundreds, with images at web addresses. When you can run code, have a script make the notes and images and send them to a link (note_upload_create) instead of writing them out.

${WRITING_RULES}

Reading the library:
- Counts are of cards unless said: a note can make several. A deck's figures include its subdecks.
- Due means in the reviews, as in Anki: suspended and buried cards are never due, and is:due and prop:due leave them out. A buried card comes back the next study day.
- Dates and study days follow the time zone the user set for connected apps (UTC when unset).`

// No check of its own: the bus validates the call, and its refusal goes back to the model.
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

function withImages(tool: string, schema: Record<string, unknown>) {
  const images = imagesParam(tool)
  return images
    ? { ...schema, properties: { ...(schema['properties'] as object), images } }
    : schema
}

// The chats are the in-app assistant's, kept outside the library.
const leftOut = new Set(
  queries.filter((query) => query.sources?.includes('chats')).map((query) => query.id),
)
const include = (id: string) => !leftOut.has(id)

const LISTEN = 'subscriptions/listen'

export function createMcpEndpoint(options: {
  stopping?: AbortSignal
  libraries: McpLibraries
  identify(request: Request): Promise<McpCaller | Response>
  version?: string
  files?: ImageFiles
  net?: ImageNet
  uploads?: Uploads<McpCaller>
  previews?: Previews
}) {
  const { libraries, uploads, previews, net = internet } = options
  const sizes = rememberedSizes()
  const files = options.files && {
    ...options.files,
    async store(userId: string, images: readonly SentImage[]) {
      await options.files!.store(userId, images)
      sizes.keep(userId, images)
    },
  }
  const tools = mcpTools({ include })

  async function runTool(caller: McpCaller, name: string, input: unknown, own?: McpCallOptions) {
    const readOnly = tools.definitions.find((tool) => tool.name === name)?.readOnly
    const started = Date.now()
    const marks: number[] = []
    const outcome = await libraries
      .use(caller.account.userId, async (library) => {
        marks.push(Date.now())
        await library.recordAccount(caller.account)
        await library.sync()
        marks.push(Date.now())
        const result = await tools.run(
          library.device.bus,
          name,
          input,
          caller.client ?? undefined,
          own,
        )
        marks.push(Date.now())
        // What it proposed reaches the user's devices now.
        if (!readOnly && !result.error && result.outcome?.status !== 'checked') await library.sync()
        marks.push(Date.now())
        return result
      })
      .catch((error: unknown) => {
        console.error(`MCP ${name} failed`, error)
        throw error
      })
    logSlow(name, started, marks)
    return outcome
  }

  const libraryOf =
    ({ account }: McpCaller) =>
    <R>(use: (bus: Bus) => Promise<R>) =>
      libraries.use(account.userId, async (library) => {
        await library.sync()
        return use(library.device.bus)
      })

  const sending = new Set<string>()

  async function callTool(caller: McpCaller, name: string, given: Record<string, unknown>) {
    if (!imagesParam(name) || !files) return runTool(caller, name, given)
    const { images, ...input } = given
    const { userId } = caller.account
    if (images !== undefined && sending.has(userId)) return { content: BUSY, error: true }
    if (images !== undefined) sending.add(userId)
    try {
      return await writeWithImages({
        run: (params, own) => runTool(caller, name, params, own),
        input,
        source: addressedImages(images, net),
        files,
        userId,
      })
    } finally {
      if (images !== undefined) sending.delete(userId)
    }
  }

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
          inputSchema: asIs(files ? withImages(tool.name, tool.inputSchema) : tool.inputSchema),
          annotations: {
            readOnlyHint: tool.readOnly,
            destructiveHint: false,
            idempotentHint: tool.readOnly,
            openWorldHint: false,
          },
        },
        async (input) => {
          const outcome = await callTool(caller, tool.name, input)
          return {
            content: [{ type: 'text' as const, text: outcome.content }],
            ...(outcome.error ? { isError: true } : {}),
          }
        },
      )
    }
    if (uploads) {
      server.registerTool(
        uploadTool.name,
        {
          description: uploadTool.description,
          inputSchema: asIs(uploadTool.inputSchema),
          annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        },
        (input) => ({
          content: [
            {
              type: 'text' as const,
              text: createLink(
                uploads,
                { userId: caller.account.userId, clientId: caller.clientId ?? '' },
                input,
              ),
            },
          ],
        }),
      )
    }
    if (uploads && previews) {
      const { userId } = caller.account
      server.registerTool(
        previewTool.name,
        {
          description: previewTool.description,
          inputSchema: asIs(previewTool.inputSchema),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        },
        async (input) => {
          const outcome = await previewCards(
            previews,
            uploads,
            { userId, clientId: caller.clientId ?? '' },
            input,
            libraryOf(caller),
            sizes.of(userId),
          )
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

  const upload = uploads
    ? createUploads<McpCaller>({
        uploads,
        net,
        sending,
        write: (caller, input, source, requestId) =>
          writeWithImages({
            run: (params, own) => runTool(caller, WRITE_NOTES, params, own),
            input,
            source,
            files,
            userId: caller.account.userId,
            requestId,
          }),
      })
    : async () => Response.json({ error: 'This server takes no uploads' }, { status: 404 })

  const preview =
    uploads && previews
      ? createPreviewPage<McpCaller>({ previews, signer: uploads, library: libraryOf })
      : async () => Response.json({ error: 'This server shows no previews' }, { status: 404 })

  const respond = async (request: Request): Promise<Response> => {
    const caller = await options.identify(request)
    if (caller instanceof Response) return caller
    const { stopping } = options
    const waits = stopping !== undefined && request.headers.get('mcp-method') === LISTEN
    const response = await handler.fetch(
      waits
        ? new Request(request, { signal: AbortSignal.any([request.signal, stopping]) })
        : request,
      { authInfo: { token: '', clientId: caller.client ?? '', scopes: [], extra: { caller } } },
    )
    if (waits) response.headers.set('connection', 'close')
    return response
  }

  return Object.assign(respond, { upload, preview })
}
