import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createTestApp, createTestServer } from '@keiko/commands/testing'
import { createMcpEndpoint, createMcpLibraries, type ImageNet } from '../src/index.ts'

export const PUBLIC = '93.184.216.34'

const text = (value: string) => new TextEncoder().encode(value)
const joined = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts))

export const png = (seed: string) =>
  joined(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), text(seed))
export const jpeg = (seed: string) => joined(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), text(seed))

export const textOf = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('')

type Body = string | Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array>

interface Answer {
  status: number
  [key: string]: unknown
}

type Page = Uint8Array | { status?: number; location?: string }

export function fakeNet(pages: Record<string, Page>, names: Record<string, string[]> = {}) {
  const asked: string[] = []
  const reached: string[] = []
  const net: ImageNet = {
    resolve: async (host) => names[host] ?? [PUBLIC],
    async get(url, address) {
      asked.push(url.href)
      reached.push(address)
      const page = pages[url.href]
      const bytes = page instanceof Uint8Array ? page : null
      const answer = page && !(page instanceof Uint8Array) ? page : {}
      return {
        status: answer.location ? 302 : (answer.status ?? (bytes ? 200 : 404)),
        location: answer.location ?? null,
        body: (async function* () {
          if (bytes) yield bytes
        })(),
        close() {},
      }
    },
  }
  return { ...net, asked, reached }
}

export async function connectTo({
  net = fakeNet({}),
  room = true,
  files = true,
  now,
  stopping,
}: {
  net?: ImageNet
  room?: boolean
  files?: boolean
  now?: () => number
  stopping?: AbortSignal
} = {}) {
  const server = createTestServer()
  const phone = createTestApp({ server, deviceId: 'phone' })
  const { deckId } = await phone.bus.execute('deck.create', { name: 'Europe', color: 'green' })
  await phone.bus.execute('sync.run')
  const stored = new Map<string, Uint8Array>()
  const issued = new Map<string, Record<string, unknown>>()
  const connection = { allowed: true, busy: false }
  const caller = {
    account: { userId: 'user-test', name: 'Ada', email: null, image: null },
    client: 'Claude',
    clientId: 'claude',
  }
  const endpoint = createMcpEndpoint({
    libraries: createMcpLibraries({ dir: null, server, now: now ?? phone.clock.now }),
    identify: async () => caller,
    net,
    ...(stopping ? { stopping } : {}),
    ...(files
      ? {
          files: {
            fits: async () => room,
            async store(_userId, images) {
              for (const image of images) stored.set(image.hash, await image.bytes())
            },
          },
        }
      : {}),
    uploads: {
      url: 'http://localhost/mcp/upload',
      issue(payload) {
        const token = `token-${issued.size}`
        issued.set(token, payload)
        return token
      },
      check: (token) => issued.get(token) ?? null,
      callerOf: async () => (connection.allowed ? caller : null),
    },
    previews: {
      url: 'http://localhost/preview',
      take: () => !connection.busy,
      downloads: async (_userId, hashes) =>
        Object.fromEntries(hashes.map((hash) => [hash, `https://files/${hash}`])),
    },
  })
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (input, init) => endpoint(new Request(input, init)),
    }),
  )
  return {
    client,
    endpoint,
    phone,
    deckId,
    stored,
    issued,
    connection,
    call: (notes: [string, object?][], more: object = {}) =>
      client.callTool({
        name: 'note_batch_write',
        arguments: {
          deckId,
          noteTypeId: 'basic',
          notes: notes.map(([Front, own = {}]) => ({ fields: { Front, Back: 'A' }, ...own })),
          ...more,
        },
      }),
    async link(more: Record<string, unknown> = {}) {
      const answer = textOf(await client.callTool({ name: 'note_upload_create', arguments: more }))
      const token = /mcp\/upload\/([\w.-]+)/.exec(answer)![1]!
      return { answer, token }
    },
    async send(token: string, body: Body): Promise<Answer> {
      const answer = await endpoint.upload(
        token,
        new Request('http://localhost/', { method: 'POST', body, duplex: 'half' } as RequestInit),
      )
      return { status: answer.status, ...((await answer.json()) as Record<string, unknown>) }
    },
    async proposals() {
      await phone.bus.execute('sync.run')
      return phone.store.all('proposals')
    },
  }
}
