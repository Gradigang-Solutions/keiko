import type { SyncView, ViewStore } from './view'
import { APP_VERSION } from './versions'

type Refusal = Pick<SyncView, 'behind' | 'outdated' | 'newer'>

const keyOf = (library: string) => `keiko.versionRefusal.${library}`

function stored(library: string): string | null {
  try {
    return localStorage.getItem(keyOf(library))
  } catch {
    return null
  }
}

function store(library: string, refusal: string | null) {
  try {
    if (refusal) localStorage.setItem(keyOf(library), refusal)
    else localStorage.removeItem(keyOf(library))
  } catch (error) {
    console.error(error)
  }
}

function read(text: string | null): Refusal | null {
  try {
    const kept = JSON.parse(text ?? 'null') as (Refusal & { app: string }) | null
    if (kept?.app !== APP_VERSION) return null
    return { behind: kept.behind, outdated: kept.outdated, newer: kept.newer }
  } catch {
    return null
  }
}

export const forgetRefusal = (library: string) => store(library, null)

export function keepRefusal(library: string, view: ViewStore) {
  let kept = stored(library)
  view.subscribe(() => {
    const { behind, outdated, newer } = view.get()
    const next =
      behind || outdated ? JSON.stringify({ app: APP_VERSION, behind, outdated, newer }) : null
    if (next === kept) return
    kept = next
    store(library, next)
  })
  view.set(read(kept) ?? {})
}
