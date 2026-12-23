import type { ServerStatus } from '@keiko/data'
import type { FileKind, PageFiles, PageRegistry, WebDevice } from '@/shared/lib/device'
import { forgetRefusal } from '@/shared/lib/sync/keptRefusal'
import type { CallWorker } from './workerCalls'
import type { WorkerEvents } from './workerEvents'

const registryMethods = [
  'get',
  'list',
  'setProfile',
  'forAccount',
  'libraryFor',
  'attach',
  'switchTo',
  'detach',
  'remove',
  'create',
  'rename',
]

export function deviceProxies(
  call: CallWorker,
  events: WorkerEvents,
): Pick<
  WebDevice,
  | 'files'
  | 'exports'
  | 'fileKind'
  | 'libraryFiles'
  | 'registry'
  | 'serverStatus'
  | 'serverVersion'
  | 'meta'
  | 'setMeta'
> {
  const files: PageFiles = {
    put: (file) => call(['files', 'put'], [file]) as Promise<string>,
    get: (hash) => call(['files', 'get'], [hash]) as Promise<Blob | null>,
    blobs: { has: (hash) => call(['files', 'has'], [hash]) as Promise<boolean> },
    download: () => call(['files', 'download'], []) as Promise<void>,
    onDownload: events.onDownload,
    byName: (name) => call(['files', 'byName'], [name]) as Promise<Blob | null>,
  }
  const registry = Object.fromEntries(
    registryMethods.map((method) => [
      method,
      (...args: unknown[]) => call(['registry', method], args),
    ]),
  ) as unknown as PageRegistry
  return {
    files,
    exports: { take: (blobId) => call(['exports', 'take'], [blobId]) as Promise<Blob | undefined> },
    fileKind: (file) => call(['fileKind'], [file]) as Promise<FileKind | null>,
    libraryFiles: {
      pick: (file) => call(['libraryFiles', 'pick'], [file]) as Promise<string>,
      drop: (id) => call(['libraryFiles', 'drop'], [id]) as Promise<void>,
    },
    registry: {
      ...registry,
      remove: async (libraryId) => {
        await registry.remove(libraryId)
        forgetRefusal(libraryId)
      },
    },
    serverStatus: () => call(['serverStatus'], []) as Promise<ServerStatus>,
    serverVersion: () => call(['serverVersion'], []) as Promise<string | null>,
    meta: (key) => call(['meta'], [key]),
    setMeta: (key, value) => call(['setMeta'], [key, value]) as Promise<void>,
  }
}
