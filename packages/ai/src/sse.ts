import { AiError, type Fetch, type FetchResponse, type Signal } from './types.ts'

type Decoder = { decode(bytes?: Uint8Array, options?: { stream: boolean }): string }

/** The runtime's UTF-8 decoder (every target has one; the packages have no DOM types). */
function decoder(): Decoder {
  const Text = (globalThis as { TextDecoder?: new () => Decoder }).TextDecoder
  if (!Text) throw new Error('This runtime has no TextDecoder')
  return new Text()
}

/** A server-sent event: its `event:` name (if any) and its `data:` lines joined. */
export interface ServerEvent {
  event: string | null
  data: string
}

/** The error a stop ends a stream with (as `fetch` does when its signal aborts). */
const stopped = () => Object.assign(new Error('Stopped'), { name: 'AbortError' })

/** The events of a server-sent event stream, as they arrive; `signal` stops it between chunks. */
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
    // Left before the end (stopped, failed, or no longer read): close the connection, so the
    // provider stops generating (and billing) the rest.
    if (!finished) await reader.cancel?.().catch(() => {})
  }
}

/** Whether `error` is a request stopped through its signal. */
export const isAbort = (error: unknown, signal?: Signal) =>
  signal?.aborted === true || (error instanceof Error && error.name === 'AbortError')

/** An error answer as an `AiError`: the key, a limit, an overloaded provider, or the message given. */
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

/**
 * Calls `fetch`, turning a network failure into an `AiError`. Only a real `AbortSignal` goes to
 * `fetch` (which refuses anything else, such as the bus's plain signals); others are checked
 * between chunks (`serverEvents`).
 */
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

/** The global `fetch`, called on `globalThis` (a detached one throws in some browsers). */
export const globalFetch: Fetch = (url, init) =>
  (globalThis as unknown as { fetch: Fetch }).fetch(url, init)
