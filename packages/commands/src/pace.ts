const TURN_MS = 20

export interface Pace {
  /** Lets other work run once this has held the thread for a moment. */
  breathe(): Promise<void>
  spent(): number
}

export const UNPACED: Pace = { breathe: () => Promise.resolve(), spent: () => 0 }

export function createPace(nextTask: () => Promise<void>): Pace {
  const started = Date.now()
  let resumed = started
  return {
    async breathe() {
      if (Date.now() - resumed < TURN_MS) return
      await nextTask()
      resumed = Date.now()
    },
    spent: () => Date.now() - started,
  }
}
