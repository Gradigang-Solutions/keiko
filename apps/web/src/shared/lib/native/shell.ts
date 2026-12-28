import type { ServerRelease } from '@keiko/data'

export interface ShellInfo {
  server: string | null
  app: 'keiko' | 'keiko-rc' | 'keiko-dev'
  version: string
}

export type ServerRefusal = 'unreachable' | 'notKeiko' | 'insecure'

export interface PhoneReminder {
  kind: 'daily' | 'streak'
  at: string
  title: string
  body: string
}

export interface ReminderAccess {
  notifications: 'granted' | 'ask' | 'denied'
  exact: boolean
}

export interface LocalNetworkAccess {
  access: 'granted' | 'ask' | 'denied'
}

export interface Shell {
  info(): Promise<ShellInfo>
  checkServer(options: { url: string }): Promise<ServerRelease & { url: string }>
  useServer(options: { url: string }): Promise<void>
  openBrowser(options: { url: string }): Promise<void>
  takeSignInLink(): Promise<{ link: string | null }>
  setTheme(options: { id: string; paper: string; dark: boolean }): Promise<void>
  leave(): Promise<void>
  startSave(): Promise<{ id: string }>
  addToSave(options: { id: string; piece: string }): Promise<void>
  finishSave(options: { id: string; name: string }): Promise<{ saved: boolean }>
  dropSave(options: { id: string }): Promise<void>
  setReminders(options: { library: string; reminders: PhoneReminder[] }): Promise<void>
  hideReminders(options: { library: string }): Promise<void>
  reminderAccess(): Promise<ReminderAccess>
  askNotifications(): Promise<void>
  askExact(): Promise<void>
  localNetworkAccess(): Promise<LocalNetworkAccess>
  askLocalNetwork(): Promise<void>
  addListener(event: 'signInLink' | 'back', listener: () => void): unknown
  addListener(event: 'systemColors', listener: (colors: Record<string, string>) => void): unknown
  addListener(event: 'reminder', listener: (tapped: { library: string }) => void): unknown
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
