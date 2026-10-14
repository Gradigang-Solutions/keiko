import { hex, packFiles, sha256, unpackFiles, type PackedFile } from '@keiko/core'
import type { ReplaceNote } from './service.ts'
import type { SyncServer } from './types.ts'

/** What the client needs of `fetch` (packages here have no DOM types). */
export type Fetch = (
  input: string,
  init: { method: string; headers: Record<string, string>; body?: string | Uint8Array },
) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
  arrayBuffer(): Promise<ArrayBuffer>
}>

export interface HttpSyncServerOptions {
  /** The API's URL (`PUBLIC_URL`). */
  url: string
  /** Defaults to the global `fetch`; tests pass the server app's own. */
  fetch?: Fetch
  /** Headers for every request: the session (a bearer token on mobile). */
  headers?: () => Record<string, string> | Promise<Record<string, string>>
}

/**
 * A request the server answered with an error: `status` says which (401: sign in again), and
 * `reason` what kind, when the server names one (`anotherAccount`: the session is another
 * account's than the library's).
 */
export class SyncHttpError extends Error {
  readonly status: number
  readonly reason: string | null
  constructor(status: number, message: string, reason: string | null = null) {
    super(message)
    this.name = 'SyncHttpError'
    this.status = status
    this.reason = reason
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
  failed: (status: number, message: string, reason: string | null) => Error,
) {
  // Called on `globalThis`: a detached `fetch` throws in some browsers.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  const base = options.url.replace(/\/$/, '')
  /**
   * `body`: JSON, or bytes as they are (a batch of files). `as`: the answer as JSON, or its
   * bytes.
   */
  return async function request<R>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    as: 'json' | 'bytes' = 'json',
  ): Promise<R> {
    const headers: Record<string, string> = { ...(await options.headers?.()) }
    const raw = body instanceof Uint8Array
    if (body !== undefined)
      headers['content-type'] = raw ? 'application/octet-stream' : 'application/json'
    const response = await send(`${base}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
    })
    if (!response.ok) {
      const answer = (await response.json().catch(() => null)) as {
        error?: string
        message?: string
        reason?: string
      } | null
      throw failed(
        response.status,
        answer?.error ?? answer?.message ?? `The server answered ${response.status}`,
        answer?.reason ?? null,
      )
    }
    if (as === 'bytes') return new Uint8Array(await response.arrayBuffer()) as R
    return (await response.json()) as R
  }
}

/** The sync server over HTTP (server.md §4), for one signed-in user. */
export function createHttpSyncServer(
  options: HttpSyncServerOptions,
): SyncServer & { status(): Promise<ServerStatus> } {
  const request = createApiClient(
    options,
    (status, message, reason) => new SyncHttpError(status, message, reason),
  )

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

/** A device of the account, as the server lists it. */
export interface DeviceInfo {
  deviceId: string
  name: string
  platform: string
  /** Its last sync request, ms; null before its first. */
  lastSyncAt: number | null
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
      await request('POST', '/auth/delete-user', {})
    },
    async listDevices(): Promise<DeviceInfo[]> {
      return (await request<{ devices: DeviceInfo[] }>('GET', '/devices')).devices
    },
    async registerDevice(device: { deviceId: string; name: string; platform: string }) {
      await request('POST', '/devices', device)
    },
    async updateProfile(profile: { name?: string; image?: string | null }): Promise<void> {
      await request('POST', '/auth/update-user', profile)
    },
    async removeDevice(deviceId: string): Promise<void> {
      await request('DELETE', `/devices/${encodeURIComponent(deviceId)}`)
    },
  }
}

/** The server refused a file request, or the store an upload. */
export class FileError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'FileError'
    this.status = status
  }
}

/**
 * The signed-in user's files on the server (server.md §5): small ones in batches through the
 * server, others straight from the object store through URLs the server signs. A file's id is
 * its SHA-256.
 */
export function createHttpFiles(options: HttpSyncServerOptions) {
  const request = createApiClient(options, (status, message) => new FileError(status, message))
  // The store gets no session: the signed URL is the permission.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  return {
    /** Uploads `bytes` unless the server has them, and returns their id. */
    async upload(bytes: Uint8Array): Promise<string> {
      const hash = hex(sha256(bytes))
      const grant = await request<
        { exists: true } | { exists: false; url: string; headers: Record<string, string> }
      >('POST', '/files', { hash, size: bytes.length })
      if (grant.exists) return hash
      const response = await send(grant.url, { method: 'PUT', headers: grant.headers, body: bytes })
      if (!response.ok) throw new FileError(response.status, `The upload of ${hash} failed`)
      return hash
    },
    /** Uploads small files in one request (`SMALL_FILE` each, `BATCH_BYTES` together). */
    async uploadBatch(files: readonly PackedFile[]): Promise<void> {
      await request('POST', '/files/batch', packFiles(files))
    },
    /**
     * The small files of `hashes` the server has, in one request; the others (large, missing,
     * or past a batch's size) are left out.
     */
    async fetchBatch(hashes: readonly string[]): Promise<PackedFile[]> {
      return unpackFiles(await request<Uint8Array>('POST', '/files/fetch', { hashes }, 'bytes'))
    },
    /** What the user stores on the server and may store, and the largest file, in bytes. */
    async usage(): Promise<{ used: number; quota: number; maxSize: number }> {
      return request<{ used: number; quota: number; maxSize: number }>('GET', '/files/usage')
    },
    /** Download URLs (short-lived) of the files of `hashes` the server has. */
    async urls(hashes: readonly string[]): Promise<Record<string, string>> {
      return (await request<{ urls: Record<string, string> }>('POST', '/files/urls', { hashes }))
        .urls
    },
  }
}

/** The server refused a backup request; the message says why. */
export class BackupError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'BackupError'
    this.status = status
  }
}

/** The signed-in user's library backups on the server (server.md §7.1). */
export function createHttpBackups(options: HttpSyncServerOptions) {
  const request = createApiClient(options, (status, message) => new BackupError(status, message))
  return {
    async list() {
      return (
        await request<{
          backups: {
            id: string
            kind: string
            epoch: string
            head: number
            createdAt: string
            note: ReplaceNote | null
          }[]
        }>('GET', '/backups')
      ).backups
    },
    async create(): Promise<{ backupId: string }> {
      const { backup } = await request<{ backup: { id: string } }>('POST', '/backups', {})
      return { backupId: backup.id }
    },
    /** `restored` false: the history was at the backup's point already, and nothing changed. */
    async restore(backupId: string): Promise<{ restored: boolean }> {
      const { restored } = await request<{ restored: boolean }>(
        'POST',
        `/backups/${encodeURIComponent(backupId)}/restore`,
        {},
      )
      return { restored }
    },
    async delete(backupId: string): Promise<void> {
      await request('DELETE', `/backups/${encodeURIComponent(backupId)}`)
    },
  }
}
