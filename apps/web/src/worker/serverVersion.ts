import { compatibility, serverRelease, SyncHttpError, type Fetch } from '@keiko/data'
import { serverFetch } from '@/shared/lib/sync/serverFetch'
import { APP_BEHIND, APP_RELEASE, SERVER_BEHIND } from '@/shared/lib/sync/versions'

export function watchServerVersion() {
  let seen: string | null = null
  const fetch: Fetch = async (input, init) => {
    const response = await serverFetch(input, init)
    const server = serverRelease(response.headers ?? new Headers())
    if (server.version === null && !response.ok) return response
    seen = server.version
    const verdict = compatibility(server, APP_RELEASE)
    if (verdict === 'compatible') return response
    const reason = verdict === 'serverTooOld' ? SERVER_BEHIND : APP_BEHIND
    throw new SyncHttpError(409, server.version ?? '', reason)
  }
  return { fetch, version: () => seen }
}
