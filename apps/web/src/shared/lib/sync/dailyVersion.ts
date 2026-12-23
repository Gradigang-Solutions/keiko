import { shell } from '../native/shell'
import type { ViewStore } from './view'
import { newerThanApp } from './versions'

const KEY = 'keiko.dailyVersion'
const DAY_MS = 24 * 60 * 60 * 1000
const LIMIT_MS = 10_000

interface Answer {
  at: number
  version: string | null
}

function lastAnswer(): Answer | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Answer | null
  } catch {
    return null
  }
}

async function ask(): Promise<Answer> {
  const response = await fetch('/api/version', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(LIMIT_MS),
  })
  if (!response.ok) throw new Error(`The server answered ${response.status}`)
  const { version } = (await response.json()) as { version?: string | null }
  const answer = { at: Date.now(), version: version ?? null }
  localStorage.setItem(KEY, JSON.stringify(answer))
  return answer
}

export function createDailyVersion(store: ViewStore, signedIn: () => Promise<boolean>) {
  let asking = false
  return async function check() {
    if (!shell() || asking) return
    asking = true
    try {
      if (await signedIn()) return
      const last = lastAnswer()
      const age = last ? Date.now() - last.at : Infinity
      if (last) store.set({ newer: newerThanApp(last.version) })
      if (age >= 0 && age <= DAY_MS) return
      store.set({ newer: newerThanApp((await ask()).version) })
    } catch {
    } finally {
      asking = false
    }
  }
}
