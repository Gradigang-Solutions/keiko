const KEY = 'keiko.versionSeen'

const listeners = new Set<() => void>()
let seen = stored()

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export const seenVersion = () => seen

export function markVersionSeen(version: string) {
  if (version === seen) return
  seen = version
  try {
    localStorage.setItem(KEY, version)
  } catch (error) {
    console.error(error)
  }
  for (const listener of listeners) listener()
}

export function onVersionSeen(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
