import type { FaceSource } from '@/features/cards'
import { typedBlob } from '@/shared/lib/typedBlob'

export const PREVIEW_PATH = '/preview'

const FILE_MS = 10_000

export interface ShownCard {
  card: string
  face: FaceSource
  files: Record<string, string>
}

export type PreviewState =
  | { step: 'loading' }
  | { step: 'expired' | 'closed' | 'empty' | 'failed' }
  | { step: 'cards'; cards: ShownCard[] }

export function allowNoInlineScript() {
  const policy = document.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = "script-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'"
  document.head.append(policy)
}

async function fetched(name: string, url: string): Promise<[string, string] | null> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(FILE_MS) })
    if (!answer.ok) return null
    // react-doctor-disable-next-line react-doctor/no-create-object-url-without-revoke -- the page shows them until it closes
    return [name, URL.createObjectURL(await typedBlob(await answer.blob(), name))]
  } catch {
    return null
  }
}

export async function readPreview(token: string): Promise<PreviewState> {
  const answer = await fetch('/api/mcp/preview', { method: 'POST', body: token })
  if (answer.status === 401) return { step: 'expired' }
  if (!answer.ok) return { step: 'failed' }
  const { cards, closed } = (await answer.json()) as { cards: ShownCard[]; closed?: string }
  if (closed) return { step: 'closed' }
  if (cards.length === 0) return { step: 'empty' }
  return {
    step: 'cards',
    cards: await Promise.all(
      cards.map(async (card) => {
        const files = await Promise.all(
          Object.entries(card.files).map(([name, url]) => fetched(name, url)),
        )
        return { ...card, files: Object.fromEntries(files.filter((file) => file !== null)) }
      }),
    ),
  }
}
