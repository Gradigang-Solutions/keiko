// The first screen is drawn once the reads under way have settled.
let inFlight = 0
const settledListeners = new Set<() => void>()

export const readStarted = () => {
  inFlight++
}

export const readEnded = () => {
  inFlight--
  if (inFlight === 0) for (const listener of settledListeners) listener()
}

// Two frames running: a read's answer mounts what reads next.
export function whenReadsSettle(): Promise<void> {
  return new Promise((resolve) => {
    const check = () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (inFlight > 0) return
          settledListeners.delete(check)
          resolve()
        }),
      )
    settledListeners.add(check)
    check()
  })
}
