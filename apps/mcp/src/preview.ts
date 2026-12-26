import { CommandError, type Bus, type ImageSizes, type McpOutcome } from '@keiko/commands'

const LINK_MS = 15 * 60_000
const PURPOSE = 'cardPreview'
const PER_PAGE = 2
const MAX_TOKEN = 8192
const LAYOUT = 'Not checked here: only an open page tells what a card cuts off'

export interface Previews {
  url: string
  take(userId: string): boolean
  downloads(userId: string, hashes: readonly string[]): Promise<Record<string, string>>
}

interface Signer<Caller> {
  issue(payload: Record<string, unknown>, ttlMs: number): string
  check(token: string): Record<string, unknown> | null
  callerOf(userId: string, clientId: string): Promise<Caller | null>
}

const ids = { type: 'string' }

export const previewTool = {
  name: 'card_preview',
  description:
    "Shows cards as Keiko draws them, also those of a pending proposal: links to pages with front and back, light and dark, at a phone's width, to look at before the user does. It picks a few cards that stand for all (each card of the note type, each field both filled and empty when notes differ, and the widest, tallest and smallest of the images you sent), gives their text, and tells what is wrong over all of them (a side that shows nothing, a file that is missing, what Keiko removes). Look once you have made or changed a note type.",
  inputSchema: {
    type: 'object',
    properties: {
      proposalId: { ...ids, description: 'The cards a pending proposal makes or changes.' },
      deckId: { ...ids, description: 'Those of a deck of the library, with its subdecks.' },
      noteIds: {
        type: 'array',
        items: ids,
        maxItems: 20,
        description:
          'Only these notes, of the library or of the proposal: at least one card of each is shown.',
      },
      query: {
        type: 'string',
        description:
          'Only the cards this search finds, as in card_search, there or in the whole library.',
      },
    },
    additionalProperties: false,
  },
}

type Library = <R>(use: (bus: Bus) => Promise<R>) => Promise<R>

export async function previewCards(
  { url }: Previews,
  { issue }: Signer<unknown>,
  { userId, clientId }: { userId: string; clientId: string },
  input: Record<string, unknown>,
  library: Library,
  imageSizes: ImageSizes,
): Promise<McpOutcome> {
  const { proposalId, deckId, noteIds, query } = input
  const target = {
    ...(proposalId === undefined ? {} : { proposalId }),
    ...(deckId === undefined ? {} : { deckId }),
    ...(noteIds === undefined ? {} : { noteIds }),
    ...(query === undefined ? {} : { query }),
  }
  try {
    const found = await library((bus) =>
      bus.query('card.preview.get', { ...target, imageSizes } as never, { paced: true }),
    )
    if (found.closed) return { content: `The user or you closed that proposal`, error: true }
    const { cards, problems, cardsRead, more, moreProblems, cardsChecked, notFound } = found
    const picked = cards.map(({ noteId, card }) => ({ noteId, card }))
    const pages = Array.from({ length: Math.ceil(picked.length / PER_PAGE) }, (_, i) => {
      const link = {
        purpose: PURPOSE,
        userId,
        clientId,
        ...(proposalId === undefined ? {} : { proposalId }),
        picked: picked.slice(i * PER_PAGE, (i + 1) * PER_PAGE),
      }
      const token = issue(link, LINK_MS)
      return `${url}?${token.slice(-8)}#${token}`
    })
    const answer = {
      cards: cards.map(({ noteId, card, front, back, face }) => ({
        noteId,
        noteType: face.noteType.name,
        card,
        front,
        back,
      })),
      problems,
      ...(pages.length > 0 ? { layout: LAYOUT } : {}),
      ...(moreProblems ? { moreProblems } : {}),
      cardsRead,
      ...(cardsChecked === undefined ? {} : { cardsChecked }),
      ...(notFound ? { notFound } : {}),
      ...(more ? { more: 'The first cards only' } : {}),
      pages,
    }
    const how =
      pages.length === 0
        ? 'No card to show.'
        : `Each page shows ${PER_PAGE} cards as they are when it loads: reload it after your next changes. The links work for 15 minutes. What a side cuts off is said in red above it. In a browser, wait for body[data-ready]. From a shell: npx -y playwright screenshot --full-page --viewport-size=1720,1000 --wait-for-selector='body[data-ready]' '<page>' cards.png (once: npx -y playwright install chromium). Without a browser, go by the texts and problems, and give the user the links. Whoever has a link can read its cards.`
    return { content: `${JSON.stringify(answer)}\n${how}` }
  } catch (error) {
    if (!(error instanceof CommandError)) throw error
    return { content: [error.message, ...error.issues].join('\n'), error: true }
  }
}

async function textUpTo(request: Request, max: number): Promise<string | null> {
  const reader = request.body?.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      reader.cancel().catch(() => undefined)
      return null
    }
    parts.push(value)
  }
  return Buffer.concat(parts).toString()
}

const json = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export function createPreviewPage<Caller>({
  previews,
  signer,
  library,
}: {
  previews: Previews
  signer: Signer<Caller>
  library(caller: Caller): Library
}) {
  return async (request: Request): Promise<Response> => {
    const token = await textUpTo(request, MAX_TOKEN)
    if (token === null) return json(413, { error: 'Too large' })
    const link = signer.check(token)
    const { purpose, userId, clientId, proposalId, picked } = link ?? {}
    const expired = () => json(401, { error: 'This link has expired: ask for another' })
    if (purpose !== PURPOSE || typeof userId !== 'string' || typeof clientId !== 'string')
      return expired()
    const caller = await signer.callerOf(userId, clientId)
    if (!caller) return expired()
    if (!previews.take(userId)) return json(429, { error: 'Too many requests: try again soon' })
    const params = { picked, ...(proposalId === undefined ? {} : { proposalId }) }
    const { cards, closed } = await library(caller)((bus) =>
      bus.query('card.preview.get', params as never, { paced: true }),
    ).catch((error: unknown) => {
      if (error instanceof CommandError) return { cards: [], closed: undefined }
      throw error
    })
    const hashes = [...new Set(cards.flatMap(({ files }) => Object.values(files)))]
    const urls = await previews.downloads(userId, hashes)
    return json(200, {
      ...(closed ? { closed } : {}),
      cards: cards.map(({ card, face, files }) => ({
        card,
        face,
        files: Object.fromEntries(
          Object.entries(files).flatMap(([name, hash]) => (urls[hash] ? [[name, urls[hash]]] : [])),
        ),
      })),
    })
  }
}
