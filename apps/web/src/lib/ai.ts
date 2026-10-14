import { createAi, type Ai, type AiStorage, type LoggedRequest, type ProviderId } from '@keiko/ai'
import { Dexie, type Table } from 'dexie'

class AiDatabase extends Dexie {
  keys!: Table<{ provider: ProviderId; key: string }, ProviderId>
  requests!: Table<LoggedRequest, string>
  constructor(name: string) {
    super(name)
    this.version(1).stores({ keys: 'provider', requests: 'id, at' })
  }
}

/**
 * The AI on this device for the open library: its provider keys and request log in a database of
 * the library's own, never synced and never sent to Keiko's server (architecture/ai.md §2).
 */
export function openDeviceAi(name: string): Ai {
  const db = new AiDatabase(name)
  const storage: AiStorage = {
    async keys() {
      return Object.fromEntries((await db.keys.toArray()).map((row) => [row.provider, row.key]))
    },
    async setKey(provider, key) {
      if (key === null) await db.keys.delete(provider)
      else await db.keys.put({ provider, key })
    },
    async requests(since) {
      return (await db.requests.where('at').aboveOrEqual(since).toArray()).toReversed()
    },
    async addRequest(request) {
      await db.requests.put(request)
    },
    async dropRequests(before) {
      await db.requests.where('at').below(before).delete()
    },
  }
  return createAi({ storage })
}
