/**
 * At most `max` requests per key in each window, counted in memory: the server runs as one
 * process (server.md §8). `take` says whether a request may go ahead.
 */
export function createRateLimit(
  { max, windowMs }: { max: number; windowMs: number },
  now = Date.now,
) {
  const windows = new Map<string, { start: number; count: number }>()
  return {
    take(key: string): boolean {
      const time = now()
      let window = windows.get(key)
      if (!window || time - window.start >= windowMs) {
        // Old windows go as new ones open, so the map holds only recent keys.
        if (windows.size > 10_000) {
          for (const [k, w] of windows) if (time - w.start >= windowMs) windows.delete(k)
        }
        windows.set(key, (window = { start: time, count: 0 }))
      }
      window.count++
      return window.count <= max
    },
  }
}

export type RateLimit = ReturnType<typeof createRateLimit>
