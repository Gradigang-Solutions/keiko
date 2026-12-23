import type { ServerRelease } from '@keiko/data'

export interface ShellInfo {
  server: string | null
  app: 'keiko' | 'keiko-rc' | 'keiko-dev'
  version: string
}

export type ServerRefusal = 'unreachable' | 'notKeiko' | 'insecure'

export interface Shell {
  info(): Promise<ShellInfo>
  checkServer(options: { url: string }): Promise<ServerRelease & { url: string }>
  useServer(options: { url: string }): Promise<void>
  openBrowser(options: { url: string }): Promise<void>
  takeSignInLink(): Promise<{ link: string | null }>
  addListener(event: 'signInLink', listener: () => void): unknown
}

interface Capacitor {
  isNativePlatform(): boolean
  Plugins: { KeikoShell?: Shell }
}

export function shell(): Shell | null {
  const { Capacitor: found } = globalThis as { Capacitor?: Capacitor }
  return found?.isNativePlatform() ? (found.Plugins.KeikoShell ?? null) : null
}

const refusals = new Set<unknown>(['unreachable', 'notKeiko', 'insecure'] satisfies ServerRefusal[])

export function serverRefusal(error: unknown): ServerRefusal | null {
  const code = error instanceof Error && 'code' in error ? error.code : null
  return refusals.has(code) ? (code as ServerRefusal) : null
}
