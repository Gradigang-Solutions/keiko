import type { AgentTools, Ai } from '@keiko/ai'
import type { AnkiExport, AnkiPackage } from '@keiko/anki'
import type { Chats, SyncRow } from '@keiko/core'
import type { AdminService } from '@keiko/data'
import type { DeviceReminders } from './account/reminders.ts'
import type { Answers } from './ai/answers.ts'
import type { Progress, Signal } from './define.ts'
import type { UiService } from './ui/types.ts'

export interface Services {
  ai?: Ai
  chats?: Chats
  answers?: Answers
  agentTools?: (options: {
    chatId?: string
    include?: (id: string, kind: 'query' | 'proposed' | 'direct') => boolean
    proposalId?: string
    task?: string
    core?: readonly string[]
  }) => AgentTools & { proposalId(): string | null }
  ui?: UiService
  auth?: AuthService
  account?: AccountService
  admin?: AdminService
  exports?: ExportService
  blobs?: BlobService
  documents?: DocumentService
  sync?: SyncService
  anki?: AnkiService
  libraryFiles?: LibraryFileService
  languages?: () => readonly string[]
  versions?: () => { app: string | null; server: string | null }
}

export interface BlobService {
  has(blobId: string): Promise<boolean>
  /** Fetched from the account's files when this device has none; null when it can't be had. */
  bytes?(blobId: string): Promise<Uint8Array | null>
}

export interface DocumentService {
  pages(blobId: string): Promise<string[]>
}

export interface SyncService {
  /** `replaced`: the server's library was replaced while this device has changes. */
  run(): Promise<{
    status: 'synced' | 'replaced'
    incoming: number
    pushed: number
    filesWaiting?: number
  }>
  /** The replaced library is kept on this device as an earlier version. */
  download(): Promise<{ backupId: string }>
  /** A new generation, which other devices download; the server keeps the old one as a backup. */
  upload(): Promise<{ generation: string }>
  /** Every row becomes this device's again, to push wherever it syncs next. */
  leaveAccount(): Promise<void>
  /**
   * Backs up the current library on this device; `remote` then uploads it. A library that has
   * synced with an account can only be replaced with `remote`.
   */
  replaceLibrary(
    rows: readonly SyncRow[],
    options: {
      remote: boolean
      reason?: ReplaceReason
      progress?: (progress: Progress) => void
      signal?: Signal
      /** Called once the checks that need no files have passed. */
      keepFiles?: () => Promise<void>
    },
  ): Promise<{ replaced: boolean; rows: number; backupId?: string }>
  status(): Promise<{
    /** `blocked`: the server holds a library this app can't read (update Keiko). */
    state: 'idle' | 'syncing' | 'replaced' | 'blocked'
    reason?: string
    generation: string | null
    pending: number
    lastSyncedAt: number | null
    progress?: { step: SyncStepName; done: number; total: number | null } | null
  }>
}

type SyncStepName = 'download' | 'prepare' | 'media' | 'upload'

/** Each import step opens the uploaded package; the service keeps it open between steps. */
export interface AnkiService {
  open(blobId: string): Promise<AnkiPackage>
  /** One write per batch where the platform can. Content-addressed; ids in order. */
  storeMedia(files: readonly Uint8Array[]): Promise<string[]>
  release(blobId: string): Promise<void>
}

/** Refusals are `AccountError`s, `reason` `freshSignIn` when the action needs a recent sign-in. */
export interface AccountService {
  /** Needs a fresh sign-in. */
  deleteAccount(): Promise<void>
  removeDevice(deviceId: string): Promise<void>
  listDevices(): Promise<
    { deviceId: string; name: string; platform: string; lastSyncAt: number | null }[]
  >
  listConnections(): Promise<{
    endpoint: string
    connections: { clientId: string; name: string; connectedAt: number }[]
  }>
  removeConnection(clientId: string): Promise<void>
  /** Passkeys and providers; `kind` is `passkey` or the provider's name. */
  listSignInMethods(): Promise<{ id: string; kind: string; name: string | null; addedAt: number }[]>
  storage(): Promise<{
    libraryBytes: number
    fileBytes: number
    usedBytes: number
    limit: number | null
  }>
  /** Needs a fresh sign-in; the account's last one is refused. */
  removeSignInMethod(id: string): Promise<void>
  renamePasskey(id: string, name: string): Promise<void>
  registerDevice(device: { deviceId: string; name: string; platform: string }): Promise<void>
  setReminders(reminders: DeviceReminders): Promise<void>
  /** Null when the server sends no reminders. */
  pushKey(): Promise<string | null>
  updateProfile(profile: { name?: string; image?: string | null }): Promise<void>
  /** A public, absolute URL: other devices and apps show it without a session. */
  pictureUrl(userId: string, hash: string): Promise<string>
}

export interface SignedInAccount {
  userId: string
  name: string
  email: string | null
  image: string | null
}

/** Signing in is the interface's ceremony, not a command: it can wait on the user for minutes. */
export interface AuthService {
  /** The browser may hold several accounts' sessions; the others stay. */
  signOut(userId: string): Promise<void>
}

export interface ExportedFile {
  blobId: string
  name: string
  type: string
  size: number
}

export interface ExportService {
  ankiPackage(
    data: Omit<AnkiExport, 'media'>,
    media: readonly { name: string; blobId: string }[],
    name: string,
  ): Promise<ExportedFile>
  text(content: string, name: string, type: string): Promise<ExportedFile>
}

export interface LibraryFileService {
  write(options: { media: boolean; name: string }): Promise<ExportedFile>
  /**
   * The file is untrusted: `keepFiles` stores its files (each must hash to its name) once the
   * caller has checked the rows.
   */
  open(blobId: string): Promise<{ rows: SyncRow[]; keepFiles(): Promise<void> }>
  versions(): Promise<LibraryVersion[]>
  openVersion(versionId: string): Promise<{ rows: SyncRow[] }>
}

export type ReplaceReason = 'download' | 'file' | 'version'

export interface LibraryVersion {
  id: string
  at: number
  /** Null on copies kept before reasons were recorded. */
  reason: ReplaceReason | null
}
