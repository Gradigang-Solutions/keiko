import { useEffect, type RefObject } from 'react'

export function useScrollActive(list: RefObject<HTMLElement | null>, active: number) {
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [list, active])
}
