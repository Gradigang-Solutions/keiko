export interface LiveEvent {
  head: number
}

export interface LiveListener {
  sessionId: string
  send(event: LiveEvent): void
  close(): void
}

/** In memory: the server is one process, so every library write passes through here. */
export function createLiveChannel() {
  const users = new Map<string, Set<LiveListener>>()

  return {
    listen(userId: string, listener: LiveListener): () => void {
      let listeners = users.get(userId)
      if (!listeners) users.set(userId, (listeners = new Set()))
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && users.get(userId) === listeners) users.delete(userId)
      }
    },
    /** `from` is the writing session; an MCP write has none, so every device hears it. */
    changed(userId: string, head: number, from?: string) {
      for (const listener of users.get(userId) ?? []) {
        if (listener.sessionId !== from) listener.send({ head })
      }
    },
    close() {
      for (const listeners of users.values()) for (const listener of listeners) listener.close()
      users.clear()
    },
  }
}

export type LiveChannel = ReturnType<typeof createLiveChannel>
