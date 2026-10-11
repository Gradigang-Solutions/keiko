import type { SyncServer } from './types.ts'

/** What the client needs of `fetch` (packages here have no DOM types). */
export type Fetch = (
  input: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export interface HttpSyncServerOptions {
  /** The API's URL (`PUBLIC_URL`). */
  url: string
  /** Defaults to the global `fetch`; tests pass the server app's own. */
  fetch?: Fetch
  /** Headers for every request: the session (a bearer token on mobile). */
  headers?: () => Record<string, string> | Promise<Record<string, string>>
}

/** A request the server answered with an error: `status` says which (401: sign in again). */
export class SyncHttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'SyncHttpError'
    this.status = status
  }
}

/** Where the user's stream is, and the server's time (for the device's clock checks). */
export interface ServerStatus {
  epoch: string
  head: number
  time: number
}

/** The sync server over HTTP (server.md §4), for one signed-in user. */
export function createHttpSyncServer(
  options: HttpSyncServerOptions,
): SyncServer & { status(): Promise<ServerStatus> } {
  // Called on `globalThis`: a detached `fetch` throws in some browsers.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  const base = options.url.replace(/\/$/, '')

  async function request<R>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<R> {
    const headers: Record<string, string> = { ...(await options.headers?.()) }
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await send(`${base}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as { error?: string } | null
      throw new SyncHttpError(
        response.status,
        error?.error ?? `The server answered ${response.status}`,
      )
    }
    return (await response.json()) as R
  }

  return {
    pull(after, epoch) {
      const epochQuery = epoch === null ? '' : `&epoch=${encodeURIComponent(epoch)}`
      return request('GET', `/sync/pull?after=${after}${epochQuery}`)
    },
    push: (body) => request('POST', '/sync/push', body),
    overwrite: (body) => request('POST', '/sync/overwrite', body),
    status: () => request('GET', '/sync/status'),
  }
}
