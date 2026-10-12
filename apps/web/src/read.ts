import { createSettingsReader, type SettingsReader } from '@keiko/commands'
import type { ReadTables, StoreChange, TableName } from '@keiko/core'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from './deviceContext'

/** What a read gets: synced data, device-only data, and settings resolved over both. */
export interface Reads {
  synced: ReadTables
  local: ReadTables
  settings: SettingsReader
}

/** `tables`, recording which ones are read. */
function tracking(tables: ReadTables, read: Set<TableName>): ReadTables {
  return {
    get: (name, id) => (read.add(name), tables.get(name, id)),
    all: (name) => (read.add(name), tables.all(name)),
    where: (name, field, value) => (read.add(name), tables.where(name, field, value)),
    range: (name, index, options) => (read.add(name), tables.range(name, index, options)),
  }
}

const touches = (change: StoreChange, read: ReadonlySet<TableName>) =>
  change.reset === true || [...change.tables].some((name) => read.has(name))

/**
 * Reads the stores, and reads again when a commit changes a table the read used (or a rebuild
 * replaces them). `undefined` until the first read resolves. `deps` are the read's inputs.
 */
export function useRead<T>(
  read: (reads: Reads) => Promise<T>,
  deps: readonly unknown[],
): T | undefined {
  const { store, localStore } = useDevice()
  const [value, setValue] = useState<T>()
  const latest = useRef(read)
  latest.current = read

  useEffect(() => {
    let live = true
    let generation = 0
    const synced = new Set<TableName>()
    const local = new Set<TableName>()
    const run = async () => {
      const mine = ++generation
      synced.clear()
      local.clear()
      const reads = {
        synced: tracking(store, synced),
        local: tracking(localStore, local),
      }
      const result = await latest.current({
        ...reads,
        settings: createSettingsReader(reads.synced, reads.local),
      })
      // A later read started meanwhile: its answer is the one to show.
      if (live && mine === generation) setValue(() => result)
    }
    const onError = (error: unknown) => console.error(error)
    run().catch(onError)
    const stopSynced = store.subscribe((change) => {
      if (touches(change, synced)) run().catch(onError)
    })
    const stopLocal = localStore.subscribe((change) => {
      if (touches(change, local)) run().catch(onError)
    })
    return () => {
      live = false
      stopSynced()
      stopLocal()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `deps` are the read's own inputs
  }, [store, localStore, ...deps])

  return value
}
