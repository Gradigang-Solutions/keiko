import type { FaceSource } from '@/features/cards'
import { typedBlob } from '@/shared/lib/typedBlob'

export const PREVIEW_PATH = '/preview'

const FILE_MS = 10_000

export interface ShownCard {
  scope: string
  card: string
  face: FaceSource
  files: Record<string, string>
}

type FetchedCard = Omit<ShownCard, 'files'> & { files: Record<string, Blob> }

type PreviewWith<Card> =
  | { step: 'loading' }
  | { step: 'expired' | 'closed' | 'empty' | 'failed' }
  | { step: 'cards'; cards: Card[] }

export type PreviewState = PreviewWith<ShownCard>

export function allowNoInlineScript() {
  const policy = document.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = "script-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'"
  document.head.append(policy)
}

async function fetched(name: string, url: string): Promise<[string, Blob] | null> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(FILE_MS) })
    if (!answer.ok) return null
    return [name, await typedBlob(await answer.blob(), name)]
  } catch {
    return null
  }
}

export async function readPreview(token: string): Promise<PreviewWith<FetchedCard>> {
  const answer = await fetch('/api/mcp/preview', { method: 'POST', body: token })
  if (answer.status === 401) return { step: 'expired' }
  if (!answer.ok) return { step: 'failed' }
  const { cards, closed } = (await answer.json()) as {
    cards: Omit<ShownCard, 'scope'>[]
    closed?: string
  }
  if (closed) return { step: 'closed' }
  if (cards.length === 0) return { step: 'empty' }
  return {
    step: 'cards',
    cards: await Promise.all(
      cards.map(async (card, i) => {
        const files = await Promise.all(
          Object.entries(card.files).map(([name, url]) => fetched(name, url)),
        )
        return {
          ...card,
          scope: `preview-${i}`,
          files: Object.fromEntries(files.filter((file) => file !== null)),
        }
      }),
    ),
  }
}

export const withFileUrls = (
  read: PreviewWith<FetchedCard>,
  urlOf: (file: Blob) => string,
): PreviewState =>
  read.step === 'cards'
    ? {
        step: 'cards',
        cards: read.cards.map((card) => ({
          ...card,
          files: Object.fromEntries(
            Object.entries(card.files).map(([name, file]) => [name, urlOf(file)]),
          ),
        })),
      }
    : read
