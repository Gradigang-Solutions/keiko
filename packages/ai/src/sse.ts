import { AiError, type Fetch, type FetchResponse, type Signal } from './types.ts'

type Decoder = { decode(bytes?: Uint8Array, options?: { stream: boolean }): string }

/** Every target has one; the packages have no DOM types. */
function decoder(): Decoder {
  const Text = (globalThis as { TextDecoder?: new () => Decoder }).TextDecoder
  if (!Text) throw new Error('This runtime has no TextDecoder')
  return new Text()
}

export interface ServerEvent {
  event: string | null
  data: string
}

/** As `fetch` ends one when its signal aborts. */
const stopped = () => Object.assign(new Error('Stopped'), { name: 'AbortError' })

export async function* serverEvents(
  response: FetchResponse,
  signal?: Signal,
): AsyncIterable<ServerEvent> {
  if (!response.body) throw new AiError('failed', 'The provider sent no answer')
  const reader = response.body.getReader()
  const text = decoder()
  let buffer = ''
  let finished = false
  try {
    for (;;) {
      if (signal?.aborted) throw stopped()
      const { done, value } = await reader.read()
      finished = done
      buffer += done ? text.decode() : text.decode(value, { stream: true })
      // Events end with a blank line; a stream may use \r\n.
      const blocks = buffer.replace(/\r\n/g, '\n').split('\n\n')
      buffer = done ? '' : blocks.pop()!
      for (const block of blocks) {
        let event: string | null = null
        const data: string[] = []
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
        }
        if (data.length > 0) yield { event, data: data.join('\n') }
      }
      if (done) return
    }
  } finally {
    // Close the connection so the provider stops generating (and billing) the rest.
    if (!finished) await reader.cancel?.().catch(() => {})
  }
}

export const isAbort = (error: unknown, signal?: Signal) =>
  signal?.aborted === true || (error instanceof Error && error.name === 'AbortError')

export async function failure(response: FetchResponse, provider: string): Promise<AiError> {
  const body = await response.text().catch(() => '')
  let message = `${provider} answered ${response.status}`
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string }
    const given = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message
    if (given) message = given
  } catch {
    // Not JSON: the status says enough.
  }
  const kind =
    response.status === 401 || response.status === 403
      ? 'key'
      : response.status === 429
        ? 'rateLimit'
        : response.status === 529 || response.status === 503
          ? 'overloaded'
          : 'failed'
  return new AiError(kind, message, response.status)
}

/** Only a real `AbortSignal` reaches `fetch`, which refuses the bus's plain ones: those are checked between chunks. */
export async function send(
  fetch: Fetch,
  url: string,
  { signal, ...rest }: Parameters<Fetch>[1],
): Promise<FetchResponse> {
  const Abort = (globalThis as { AbortSignal?: abstract new () => unknown }).AbortSignal
  const init = signal && Abort && signal instanceof Abort ? { ...rest, signal } : rest
  if (signal?.aborted) throw stopped()
  try {
    return await fetch(url, init)
  } catch (error) {
    if (isAbort(error, signal)) throw error
    throw new AiError('network', 'The provider can’t be reached: check the connection')
  }
}

/** Called on `globalThis`: a detached one throws in some browsers. */
export const globalFetch: Fetch = (url, init) =>
  (globalThis as unknown as { fetch: Fetch }).fetch(url, init)
