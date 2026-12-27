import type { SqliteDriver } from '@keiko/store-sqlite'

const fileId = /^[0-9a-f]{64}$/

// Files stored before the list (`user_version` 0) are listed from the directory once.
export async function listStoredBefore(
  db: SqliteDriver,
  dir: FileSystemDirectoryHandle,
  list: (hash: string, size: number, bytes: null) => void,
) {
  if (Number(db.prepare('PRAGMA user_version').get()?.['user_version'] ?? 0) !== 0) return
  const found: { hash: string; size: number }[] = []
  for await (const [name, handle] of (
    dir as FileSystemDirectoryHandle & {
      entries(): AsyncIterable<[string, FileSystemHandle]>
    }
  ).entries()) {
    if (handle.kind === 'file' && fileId.test(name)) {
      found.push({ hash: name, size: (await (handle as FileSystemFileHandle).getFile()).size })
    }
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const { hash, size } of found) list(hash, size, null)
    db.exec('PRAGMA user_version = 1')
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// Clean-ups work in steps so the worker can answer between them: done at once, one held a phone's
// worker for minutes (160 MB of media rewritten by a VACUUM).
const STEP_FILES = 200
const STEP_PAGES = 256

const giveWay = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

export function fileStoreUpkeep(db: SqliteDriver, dir: FileSystemDirectoryHandle) {
  // `auto_vacuum` 2 is incremental.
  const pragma = (name: string) => Number(db.prepare(`PRAGMA ${name}`).get()?.[name] ?? 0)
  async function forget(ids: readonly string[]) {
    let count = 0
    for (let at = 0; at < ids.length; at += STEP_FILES) {
      if (at > 0) await giveWay()
      const gone = ids.slice(at, at + STEP_FILES).flatMap((id) => {
        const found = db.prepare('SELECT bytes IS NULL AS large FROM files WHERE id = ?').get(id)
        return found ? [{ id, large: Boolean(found['large']) }] : []
      })
      if (gone.length === 0) continue
      db.exec('BEGIN IMMEDIATE')
      try {
        const unlist = db.prepare('DELETE FROM files WHERE id = ?')
        for (const file of gone) unlist.run(file.id)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      // Unlisted first: a file whose removal fails is only space, never a row without its file.
      await Promise.all(
        gone.filter((file) => file.large).map((file) => dir.removeEntry(file.id).catch(() => {})),
      )
      count += gone.length
    }
    return count
  }
  // A database made before incremental vacuuming takes it on with one VACUUM, once.
  async function reclaim() {
    if (pragma('auto_vacuum') !== 2) {
      db.exec('VACUUM')
      return
    }
    while (pragma('freelist_count') > 0) {
      db.exec(`PRAGMA incremental_vacuum(${STEP_PAGES})`)
      await giveWay()
    }
  }
  return { forget, reclaim }
}
