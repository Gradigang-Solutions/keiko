import { createContext, useContext, useEffect } from 'react'

export const ModalReady = createContext<((ready: boolean) => void) | null>(null)

export function useModalReady(ready: boolean) {
  const report = useContext(ModalReady)
  useEffect(() => {
    report?.(ready)
  }, [report, ready])
  useEffect(() => () => report?.(false), [report])
}
