export const PROTOCOL = 1
const OLDEST_SERVER = 1
export const OLDEST_APP = 1

export interface ServerRange {
  protocol: number
  oldestApp: number
}

export interface AppRange {
  protocol: number
  oldestServer: number
}

export type Compatibility = 'compatible' | 'serverTooOld' | 'appTooOld'

const protocolIn = (value: string | null) => (/^\d+$/.test(value ?? '') ? Number(value) : 0)

export function serverRange(headers: { get(name: string): string | null }): ServerRange {
  return {
    protocol: protocolIn(headers.get('Keiko-Protocol')),
    oldestApp: protocolIn(headers.get('Keiko-Oldest-App')),
  }
}

export function compatibility(
  server: ServerRange,
  app: AppRange = { protocol: PROTOCOL, oldestServer: OLDEST_SERVER },
): Compatibility {
  if (server.protocol < app.oldestServer) return 'serverTooOld'
  if (app.protocol < server.oldestApp) return 'appTooOld'
  return 'compatible'
}
