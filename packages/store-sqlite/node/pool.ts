export interface FilePoolOptions<T> {
  open(key: string): Promise<T>
  close(value: T): void
  /** How many idle files stay open; the least recently used close first. */
  keepOpen: number
  /** The error a use gets while its key is being deleted. */
  refused(key: string): Error
}

interface Entry<T> {
  value: Promise<T>
  busy: number
  idle: (() => void)[]
}

/** Open files by key (a user's), kept open while in use and a while after. */
export function createFilePool<T>(options: FilePoolOptions<T>) {
  const entries = new Map<string, Entry<T>>()
  const deleting = new Set<string>()

  function release(entry: Entry<T>) {
    entry.busy--
    if (entry.busy === 0) for (const done of entry.idle.splice(0)) done()
  }

  function idle(entry: Entry<T>): Promise<void> {
    if (entry.busy === 0) return Promise.resolve()
    return new Promise((resolve) => entry.idle.push(resolve))
  }

  async function shut(entry: Entry<T>) {
    await idle(entry)
    const value = await entry.value.catch(() => null)
    if (value !== null) options.close(value)
  }

  function trim() {
    for (const [key, entry] of entries) {
      if (entries.size <= options.keepOpen) return
      if (entry.busy > 0) continue
      entries.delete(key)
      void shut(entry)
    }
  }

  return {
    /** Runs `fn` on the key's file, opened if it isn't; the file stays open until `fn` ends. */
    async use<R>(key: string, fn: (value: T) => Promise<R>): Promise<R> {
      if (deleting.has(key)) throw options.refused(key)
      let entry = entries.get(key)
      if (entry) {
        // Most recently used last.
        entries.delete(key)
      } else {
        const value = options.open(key)
        const made: Entry<T> = { value, busy: 0, idle: [] }
        value.catch(() => {
          if (entries.get(key) === made) entries.delete(key)
        })
        entry = made
      }
      entries.set(key, entry)
      entry.busy++
      try {
        return await fn(await entry.value)
      } finally {
        release(entry)
        trim()
      }
    },

    has(key: string) {
      return entries.has(key)
    },

    /** Closes the key's file once its uses end, then runs `remove`; uses meanwhile are refused. */
    async delete(key: string, remove: () => void) {
      deleting.add(key)
      try {
        const entry = entries.get(key)
        entries.delete(key)
        if (entry) await shut(entry)
        remove()
      } finally {
        deleting.delete(key)
      }
    },

    async close() {
      const open = [...entries.values()]
      entries.clear()
      for (const entry of open) await shut(entry)
    },
  }
}
