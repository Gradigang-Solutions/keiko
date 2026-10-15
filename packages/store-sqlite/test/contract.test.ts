import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach } from 'vitest'
import type { DeviceStore } from '@keiko/core'
import { deviceStoreContract, storeContract, type ContractStoreOptions } from '@keiko/data/contract'
import { openNodeSqlite } from '../node/index.ts'
import { openSqliteStore, type SqliteDriver } from '../src/index.ts'

// Each store on a file of its own, so a reopen opens the same database again.
const dir = mkdtempSync(join(tmpdir(), 'keiko-sqlite-'))
const open: SqliteDriver[] = []
const files = new WeakMap<DeviceStore, { path: string; options: ContractStoreOptions }>()
let n = 0

// Listener errors are part of the contract under test, not reports to make.
const quiet = { onListenerError: () => {} }

function openAt(path: string, options: ContractStoreOptions = {}) {
  const driver = openNodeSqlite(path)
  open.push(driver)
  const store = openSqliteStore(driver, { ...quiet, ...options })
  files.set(store, { path, options })
  return store
}

const create = (options: ContractStoreOptions = {}) => openAt(join(dir, `${++n}.sqlite`), options)

function cleanup() {
  for (const driver of open.splice(0)) driver.close()
}

afterEach(cleanup)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

storeContract('sqlite', { create, cleanup })
deviceStoreContract('sqlite', {
  create,
  reopen(store) {
    const { path, options } = files.get(store)!
    return openAt(path, options)
  },
  cleanup,
})
