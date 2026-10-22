import { useEffect, useRef, useState } from 'react'
import { sameDeps } from './useQueries'

export function useAsync<T>(read: () => Promise<T>, deps: readonly unknown[]): T | undefined {
  const [state, setState] = useState<{ deps: readonly unknown[]; value: T }>()
  const latest = useRef(read)
  latest.current = read
  useEffect(() => {
    let live = true
    latest
      .current()
      .then((value) => live && setState({ deps, value }))
      .catch((error: unknown) => console.error(error))
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `deps` are the read's own inputs
  }, deps)
  return state && sameDeps(state.deps, deps) ? state.value : undefined
}
