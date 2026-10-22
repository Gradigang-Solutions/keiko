import { useEffect, type RefObject } from 'react'

/** Keeps the active row (`data-active`) in view as the arrows move it. */
export function useScrollActive(list: RefObject<HTMLElement | null>, active: number) {
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [list, active])
}
