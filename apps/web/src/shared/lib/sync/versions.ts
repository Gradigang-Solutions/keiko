import { compareVersions, type Release } from '@keiko/data'

export const APP_VERSION = import.meta.env.KEIKO_VERSION

export const APP_RELEASE: Release = {
  version: APP_VERSION,
  compatibility: import.meta.env.KEIKO_COMPATIBILITY,
}

export const SERVER_BEHIND = 'serverBehind'
export const APP_BEHIND = 'appBehind'

export const RELEASES = 'https://github.com/Gradigang-Solutions/keiko/releases'

const isCandidate = (version: string) => version.includes('-')

export function updateFor(server: string, app: string): string | null {
  if (compareVersions(server, app) <= 0 || isCandidate(server) !== isCandidate(app)) return null
  return `${RELEASES}/tag/v${server}`
}

export function newerThanApp(server: string | null): string | null {
  try {
    return server !== null && compareVersions(server, APP_VERSION) > 0 ? server : null
  } catch {
    return null
  }
}
