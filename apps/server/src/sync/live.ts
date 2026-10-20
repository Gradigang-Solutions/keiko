/** What a listening device hears: the library changed, and its head now. */
export interface LiveEvent {
  head: number
}

export interface LiveListener {
  sessionId: string
  send(event: LiveEvent): void
  close(): void
}

/**
 * The live channel (server.md §4.1): who listens for each user's library changes, in this
 * process's memory. The server is one process, holding a SQLite file per user, so every write
 * passes through here.
 */
export function createLiveChannel() {
  const users = new Map<string, Set<LiveListener>>()

  return {
    /** Listens for `userId`'s changes, except those its own session made; returns the stop. */
    listen(userId: string, listener: LiveListener): () => void {
      let listeners = users.get(userId)
      if (!listeners) users.set(userId, (listeners = new Set()))
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && users.get(userId) === listeners) users.delete(userId)
      }
    },
    /**
     * `userId`'s library changed (`SyncServiceOptions.onChanged`): every listener hears it but
     * the session that made the change (`from`; none for an MCP client's, heard by every device).
     */
    changed(userId: string, head: number, from?: string) {
      for (const listener of users.get(userId) ?? []) {
        if (listener.sessionId !== from) listener.send({ head })
      }
    },
    /** Ends every stream (the server is stopping): devices reconnect to the next one. */
    close() {
      for (const listeners of users.values()) for (const listener of listeners) listener.close()
      users.clear()
    },
  }
}

export type LiveChannel = ReturnType<typeof createLiveChannel>
