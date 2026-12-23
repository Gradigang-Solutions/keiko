import { compatibility, serverRange, SyncHttpError, type Fetch } from '@keiko/data'
import { APP_BEHIND, SERVER_BEHIND } from '@/shared/lib/sync/versions'

export function watchServerVersion() {
  let seen: string | null = null
  const fetch: Fetch = async (input, init) => {
    const response = await (globalThis as unknown as { fetch: Fetch }).fetch(input, init)
    const version = response.headers?.get('keiko-version') ?? null
    if (version === null && !response.ok) return response
    seen = version
    const verdict = compatibility(serverRange(response.headers ?? new Headers()))
    if (verdict === 'compatible') return response
    const reason = verdict === 'serverTooOld' ? SERVER_BEHIND : APP_BEHIND
    throw new SyncHttpError(409, version ?? '', reason)
  }
  return { fetch, version: () => seen }
}
