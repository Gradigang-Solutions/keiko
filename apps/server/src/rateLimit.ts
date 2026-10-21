/** Counted in memory: the server runs as one process. */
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
