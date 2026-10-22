import { createContext, useContext, useEffect } from 'react'

/** How a form inside `ModalFrame` tells it whether its action can run. */
export const ModalReady = createContext<((ready: boolean) => void) | null>(null)

/** The modal's action button follows `ready`: off while the form can't be submitted. */
export function useModalReady(ready: boolean) {
  const report = useContext(ModalReady)
  useEffect(() => {
    report?.(ready)
  }, [report, ready])
  useEffect(() => () => report?.(false), [report])
}
