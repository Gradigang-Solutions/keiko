import { hex, packFiles, sha256, unpackFiles, type PackedFile } from '@keiko/core'
import type { ServerStatus, SyncServer } from './types.ts'

/** Packages here have no DOM types. */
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
  url: string
  fetch?: Fetch
  headers?: () => Record<string, string> | Promise<Record<string, string>>
}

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

export const FRESH_SIGN_IN = 'freshSignIn'

// Better Auth's `SESSION_EXPIRED` (an old session for deleting the account) is our `freshSignIn`.
export function refusalReason(
  answer: { reason?: string | undefined; code?: string | undefined } | null,
): string | null {
  if (answer?.reason) return answer.reason
  if (answer?.code === 'SESSION_EXPIRED') return FRESH_SIGN_IN
  return answer?.code ?? null
}

function createApiClient(
  options: HttpSyncServerOptions,
  failed: (status: number, message: string, reason: string | null) => Error,
) {
  // Called on `globalThis`: a detached `fetch` throws in some browsers.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  const base = options.url.replace(/\/$/, '')
  return async function request<R>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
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
        code?: string
      } | null
      throw failed(
        response.status,
        answer?.error ?? answer?.message ?? `The server answered ${response.status}`,
        refusalReason(answer),
      )
    }
    if (as === 'bytes') return new Uint8Array(await response.arrayBuffer()) as R
    return (await response.json()) as R
  }
}

export function createHttpSyncServer(options: HttpSyncServerOptions): SyncServer {
  const request = createApiClient(
    options,
    (status, message, reason) => new SyncHttpError(status, message, reason),
  )

  return {
    pull(after, generation, asked) {
      const query =
        (generation === null ? '' : `&generation=${encodeURIComponent(generation)}`) +
        (asked?.graves === false ? '&graves=0' : '')
      return request('GET', `/sync/pull?after=${after}${query}`)
    },
    push: (body) => request('POST', '/sync/push', body),
    upload: (body) => request('POST', '/sync/upload', body),
    status: () => request<ServerStatus>('GET', '/sync/status'),
  }
}

class AccountError extends Error {
  readonly status: number
  readonly reason: string | null
  constructor(status: number, message: string, reason: string | null = null) {
    super(message)
    this.name = 'AccountError'
    this.status = status
    this.reason = reason
  }
}

export interface DeviceInfo {
  deviceId: string
  name: string
  platform: string
  /** null before its first sync. */
  lastSyncAt: number | null
}

export interface ConnectionInfo {
  clientId: string
  name: string
  connectedAt: number
}

export interface SignInMethod {
  id: string
  /** `passkey`, or the provider's name. */
  kind: string
  /** A passkey's. */
  name: string | null
  addedAt: number
}

export function createHttpAccountService(options: HttpSyncServerOptions) {
  const request = createApiClient(
    options,
    (status, message, reason) => new AccountError(status, message, reason),
  )
  return {
    async deleteAccount(): Promise<void> {
      // Better Auth's answer to an old session: deleting needs a fresh sign-in.
      await request('POST', '/auth/delete-user', {}).catch((error: unknown) => {
        throw error instanceof AccountError && error.reason === FRESH_SIGN_IN
          ? new AccountError(error.status, 'Sign in again to delete your account', FRESH_SIGN_IN)
          : error
      })
    },
    async listDevices(): Promise<DeviceInfo[]> {
      return (await request<{ devices: DeviceInfo[] }>('GET', '/devices')).devices
    },
    async registerDevice(device: { deviceId: string; name: string; platform: string }) {
      await request('POST', '/devices', device)
    },
    async setReminders({
      deviceId,
      ...reminders
    }: {
      deviceId: string
      [field: string]: unknown
    }): Promise<void> {
      await request('PUT', `/devices/${encodeURIComponent(deviceId)}/reminders`, reminders)
    },
    async pushKey(): Promise<string | null> {
      return (await request<{ publicKey: string | null }>('GET', '/reminders/key')).publicKey
    },
    async updateProfile(profile: { name?: string; image?: string | null }): Promise<void> {
      await request('POST', '/auth/update-user', profile)
    },
    async removeDevice(deviceId: string): Promise<void> {
      await request('DELETE', `/devices/${encodeURIComponent(deviceId)}`)
    },
    listConnections(): Promise<{ endpoint: string; connections: ConnectionInfo[] }> {
      return request('GET', '/connections')
    },
    async removeConnection(clientId: string): Promise<void> {
      await request('DELETE', `/connections/${encodeURIComponent(clientId)}`)
    },
    async listSignInMethods(): Promise<SignInMethod[]> {
      return (await request<{ methods: SignInMethod[] }>('GET', '/account/sign-in-methods')).methods
    },
    async removeSignInMethod(id: string): Promise<void> {
      await request('DELETE', `/account/sign-in-methods/${encodeURIComponent(id)}`)
    },
    async renamePasskey(id: string, name: string): Promise<void> {
      await request('POST', '/auth/passkey/update-passkey', { id, name })
    },
  }
}

class FileError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'FileError'
    this.status = status
  }
}

export function createHttpFiles(options: HttpSyncServerOptions) {
  const request = createApiClient(options, (status, message) => new FileError(status, message))
  // The store gets no session: the signed URL is the permission.
  const send: Fetch =
    options.fetch ??
    ((input, init) => (globalThis as unknown as { fetch: Fetch }).fetch(input, init))
  return {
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
    async uploadBatch(files: readonly PackedFile[]): Promise<void> {
      await request('POST', '/files/batch', packFiles(files))
    },
    async fetchBatch(files: readonly { hash: string; size: number }[]): Promise<PackedFile[]> {
      return unpackFiles(await request<Uint8Array>('POST', '/files/fetch', { files }, 'bytes'))
    },
    async urls(hashes: readonly string[]): Promise<Record<string, string>> {
      return (await request<{ urls: Record<string, string> }>('POST', '/files/urls', { hashes }))
        .urls
    },
  }
}

export type RegistrationMode = 'open' | 'invite' | 'closed'
export type SignUpMethod = 'google' | 'github' | 'discord' | 'passkey'
export type SharedFiles = 'full' | 'split'
export type OwnQuota = 'default' | 'unlimited' | number

export interface AdminAccount {
  userId: string
  name: string
  email: string | null
  image: string | null
  createdAt: number
  lastSyncAt: number | null
  deviceCount: number
  signIn: string[]
  admin: boolean
  libraryBytes: number
  fileBytes: number | null
  usedBytes: number
  limit: number | null
}

export interface AdminAccountDetail extends AdminAccount {
  quota: OwnQuota
  fileCount: number | null
  mcpBytes: number
  sessions: number
  passkeys: number
  devices: {
    deviceId: string
    name: string
    platform: string
    createdAt: number
    lastSyncAt: number | null
  }[]
  library: { cards: number; notes: number; reviews: number; media: number } | null
}

export interface AdminOverview {
  accounts: number
  syncedToday: number
  devices: number
  storage: { files: number | null; libraries: number; mcpCache: number }
  disk: { total: number; free: number; low: boolean }
  newAccounts: number[]
  top: AdminAccount[]
  overLimit: number
  services: { files: 'up' | 'down' | 'off'; lastCollect: number | null }
  version: string | null
}

export interface ServerNotice {
  text: string
}

export interface ServerSettings {
  notice: ServerNotice | null
  cacheDays: number | null
  diskWarning: number
  metrics: boolean
  version: string | null
}

export interface Invite {
  id: string
  code: string
  label: string
  maxUses: number
  uses: number
  expiresAt: number | null
  createdAt: number
}

export interface Registration {
  mode: RegistrationMode
  locked: boolean
  invites: Invite[]
  methods: SignUpMethod[]
  domains: string[]
  accountCap: number | null
  available: SignUpMethod[]
  accounts: number
}

export interface SignUpRules {
  methods?: SignUpMethod[]
  domains?: string[]
  accountCap?: number | null
}

export interface StorageSettings {
  quota: number | null
  sharedFiles: SharedFiles
}

const adminAccount = (userId: string) => `/admin/accounts/${encodeURIComponent(userId)}`

export function createHttpAdminService(options: HttpSyncServerOptions) {
  const request = createApiClient(
    options,
    (status, message, reason) => new AccountError(status, message, reason),
  )
  return {
    async access(): Promise<boolean> {
      return (await request<{ admin: boolean }>('GET', '/admin/access')).admin
    },
    overview: () => request<AdminOverview>('GET', '/admin/overview'),
    async listAccounts(search: string | null): Promise<AdminAccount[]> {
      const query = search ? `?search=${encodeURIComponent(search)}` : ''
      return (await request<{ accounts: AdminAccount[] }>('GET', `/admin/accounts${query}`))
        .accounts
    },
    getAccount: (userId: string) => request<AdminAccountDetail>('GET', adminAccount(userId)),
    async signOutAccount(userId: string): Promise<void> {
      await request('POST', `${adminAccount(userId)}/sign-out`, {})
    },
    async setRole(userId: string, admin: boolean): Promise<void> {
      await request('PUT', `${adminAccount(userId)}/role`, { admin })
    },
    async deleteAccount(userId: string): Promise<void> {
      await request('DELETE', adminAccount(userId))
    },
    registration: () => request<Registration>('GET', '/admin/registration'),
    async setRegistration(mode: RegistrationMode): Promise<void> {
      await request('PUT', '/admin/registration', { mode })
    },
    createInvite: (invite: {
      id: string
      label: string
      maxUses: number
      expiresAt: number | null
    }) => request<Invite>('POST', '/admin/invites', invite),
    async setQuota(userId: string, quota: OwnQuota): Promise<void> {
      await request('PUT', `${adminAccount(userId)}/quota`, { quota })
    },
    async setRules(rules: SignUpRules): Promise<void> {
      await request('PUT', '/admin/registration/rules', rules)
    },
    storage: () => request<StorageSettings>('GET', '/admin/storage'),
    async setStorage(settings: Partial<StorageSettings>): Promise<void> {
      await request('PUT', '/admin/storage', settings)
    },
    async alerts(): Promise<number> {
      return (await request<{ alerts: number }>('GET', '/admin/alerts')).alerts
    },
    server: () => request<ServerSettings>('GET', '/admin/server'),
    async setServer(
      settings: Partial<{ notice: string | null; cacheDays: number | null; diskWarning: number }>,
    ): Promise<void> {
      await request('PUT', '/admin/server', settings)
    },
    async notice(): Promise<ServerNotice | null> {
      return (await request<{ notice: ServerNotice | null }>('GET', '/notice')).notice
    },
    async deleteInvite(id: string): Promise<void> {
      await request('DELETE', `/admin/invites/${encodeURIComponent(id)}`)
    },
  }
}

export type AdminService = ReturnType<typeof createHttpAdminService>
