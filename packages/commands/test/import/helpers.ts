import { onTestFinished } from 'vitest'
import { openAnkiPackage, type AnkiPackage, type Generation } from '@keiko/anki'
import { openNodeSqlite } from '@keiko/anki/node'
import { buildPackage, bytesSource, sample, type Collection } from '@keiko/anki/testing'
import { hex, sha256 } from '@keiko/core'
import type { AnkiService } from '../../src/define.ts'
import { createTestApp, type TestApp, type TestAppOptions } from '../../src/testing/index.ts'
import { seed } from '../fixture.ts'

/**
 * Anki packages "uploaded" for a test: opened with the real reader, media stored by content
 * hash. Packages are closed when the test ends.
 */
export function ankiFiles() {
  const files = new Map<string, Uint8Array>()
  const opened = new Map<string, Promise<AnkiPackage>>()
  const blobs = new Map<string, Uint8Array>()
  const service: AnkiService = {
    open(blobId) {
      let pkg = opened.get(blobId)
      if (!pkg) {
        const bytes = files.get(blobId)
        if (!bytes) throw new Error(`No upload ${blobId}`)
        pkg = openAnkiPackage(bytesSource(bytes), openNodeSqlite)
        opened.set(blobId, pkg)
      }
      return pkg
    },
    async storeMedia(media) {
      return media.map((data) => {
        const blobId = hex(sha256(data))
        blobs.set(blobId, data)
        return blobId
      })
    },
    async release(blobId) {
      const pkg = opened.get(blobId)
      opened.delete(blobId)
      if (pkg) await (await pkg).close()
    },
  }
  onTestFinished(async () => {
    for (const blobId of opened.keys()) await service.release(blobId)
  })
  return {
    service,
    blobs,
    async upload(
      blobId: string,
      collection: Collection = sample,
      generation: Generation = 'latest',
    ) {
      files.set(blobId, await buildPackage(collection, generation))
    },
    /** A package's bytes as they are (one Keiko exported). */
    put(blobId: string, bytes: Uint8Array) {
      files.set(blobId, bytes)
    },
  }
}

/** The seeded library on a device that can import. */
export async function importingApp(
  files: ReturnType<typeof ankiFiles>,
  options: TestAppOptions = {},
): Promise<TestApp & { ids: Awaited<ReturnType<typeof seed>> }> {
  const app = createTestApp({ ...options, anki: files.service })
  return { ...app, ids: await seed(app) }
}

/** A changed copy of a collection (`structuredClone` keeps its typed arrays). */
export function variant(change: (collection: Collection) => void, base: Collection = sample) {
  const copy = structuredClone(base)
  change(copy)
  return copy
}

/** A step-counting signal: aborted once `steps` steps have run (a cancel, or the app closed). */
export function stopAfter(steps: number) {
  let left = steps
  return {
    signal: {
      get aborted() {
        return left <= 0
      },
    },
    onProgress: () => {
      left--
    },
  }
}
