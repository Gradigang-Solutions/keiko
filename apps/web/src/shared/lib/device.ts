import type { AnswerEvent, Bus, CommandId, CommandMap } from '@keiko/commands'
import type { TableName } from '@keiko/core'
import type { ServerStatus, SyncProgress } from '@keiko/data'
import type { Library, Profile } from './account/library'

export type ReadSource = TableName | 'chats' | 'history'

export interface DeviceChange {
  tables: ReadonlySet<ReadSource>
  reset: boolean
}

export interface PageFiles {
  put(file: Blob): Promise<string>
  get(hash: string): Promise<Blob | null>
  blobs: { has(hash: string): Promise<boolean> }
  download(): Promise<void>
  onDownload(listener: (progress: { done: number; total: number }) => void): () => void
  byName(name: string): Promise<Blob | null>
}

export interface PageRegistry {
  get(libraryId: string): Promise<Library | undefined>
  list(): Promise<Library[]>
  setProfile(accountId: string, profile: Profile): Promise<void>
  forAccount(accountId: string): Promise<Library | undefined>
  libraryFor(accountId: string): Promise<Library>
  attach(libraryId: string, accountId: string): Promise<void>
  switchTo(libraryId: string): Promise<void>
  detach(libraryId: string): Promise<void>
  // Its files are deleted at the next start, when nothing has them open.
  remove(libraryId: string): Promise<void>
  create(name: string): Promise<Library>
  rename(libraryId: string, name: string): Promise<void>
}

export type FileKind = 'library' | 'anki'

export interface QueryAnswer {
  value: unknown
  tables: ReadSource[]
}

export interface WebDevice {
  bus: Bus
  /** What a run would return, and the cards it would add and remove, changing nothing. */
  preview<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
  ): Promise<{ result: CommandMap[K]['result']; cards: { added: number; removed: number } }>
  query(id: string, params: unknown): Promise<QueryAnswer>
  onChange(listener: (change: DeviceChange) => void): () => void
  onAnswer(listener: (chatId: string, seq: number, event: AnswerEvent) => void): () => void
  onSyncProgress(listener: (progress: SyncProgress | null) => void): () => void
  files: PageFiles
  exports: { take(blobId: string): Promise<Blob | undefined> }
  fileKind(file: Blob): Promise<FileKind | null>
  libraryFiles: { pick(file: Blob): Promise<string>; drop(id: string): Promise<void> }
  deviceId: string
  library: Library
  registry: PageRegistry
  serverStatus(): Promise<ServerStatus>
  serverVersion(): Promise<string | null>
  meta(key: string): Promise<unknown>
  setMeta(key: string, value: unknown): Promise<void>
}
