const listeners = new Set<() => void>()
let rounds = 0

export const round = () => rounds

export function onRenew(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function renewScreens(): void {
  rounds += 1
  for (const listener of listeners) listener()
}
