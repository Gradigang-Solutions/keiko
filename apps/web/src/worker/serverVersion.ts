import { SyncHttpError, type Fetch } from '@keiko/data'
import { APP_VERSION, compareVersions, SERVER_BEHIND } from '@/shared/lib/sync/versions'

export function watchServerVersion() {
  let seen: string | null = null
  const fetch: Fetch = async (input, init) => {
    const response = await (globalThis as unknown as { fetch: Fetch }).fetch(input, init)
    const version = response.headers?.get('keiko-version') ?? null
    if (version === null && !response.ok) return response
    seen = version
    if (version === null || compareVersions(APP_VERSION, version) > 0) {
      throw new SyncHttpError(409, version ?? '', SERVER_BEHIND)
    }
    return response
  }
  return { fetch, version: () => seen }
}
