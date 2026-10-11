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

/**
 * JSON requests to the API as the signed-in user; an error answer becomes `failed(status,
 * message)`, with the server's message (ours: `error`; Better Auth's: `message`).
 */
export function createApiClient(
  options: HttpSyncServerOptions,
  failed: (status: number, message: string) => Error,
) {
  // Called on `globalThis`: a detached `fetch` throws in some browsers.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  const base = options.url.replace(/\/$/, '')
  return async function request<R>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<R> {
    const headers: Record<string, string> = { ...(await options.headers?.()) }
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await send(`${base}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    if (!response.ok) {
      const answer = (await response.json().catch(() => null)) as {
        error?: string
        message?: string
      } | null
      throw failed(
        response.status,
        answer?.error ?? answer?.message ?? `The server answered ${response.status}`,
      )
    }
    return (await response.json()) as R
  }
}

/** The sync server over HTTP (server.md §4), for one signed-in user. */
export function createHttpSyncServer(
  options: HttpSyncServerOptions,
): SyncServer & { status(): Promise<ServerStatus> } {
  const request = createApiClient(options, (status, message) => new SyncHttpError(status, message))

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

/** The account refused a request; the message says what to do. `status` 401: sign in again. */
export class AccountError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'AccountError'
    this.status = status
  }
}

/** The signed-in account on the server (server.md §3), as the account commands use it. */
export function createHttpAccountService(options: HttpSyncServerOptions) {
  const request = createApiClient(options, (status, message) =>
    // Better Auth's answer to an old session: deleting needs a fresh sign-in.
    status === 400 && /re-?authenticate|session expired/i.test(message)
      ? new AccountError(status, 'Sign in again to delete your account')
      : new AccountError(status, message),
  )
  return {
    async deleteAccount(): Promise<void> {
      await request('POST', '/api/auth/delete-user', {})
    },
    async removeDevice(deviceId: string): Promise<void> {
      await request('DELETE', `/devices/${encodeURIComponent(deviceId)}`)
    },
  }
}
