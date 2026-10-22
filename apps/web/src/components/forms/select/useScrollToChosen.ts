import { useRef } from 'react'

/** Scrolls a cmdk list to its chosen item once per opening: cmdk calls the list's ref on every render. */
export function useScrollToChosen() {
  const shown = useRef(false)
  const ref = (list: HTMLDivElement | null) => {
    if (!list || shown.current) return
    shown.current = true
    list.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }
  const reset = () => {
    shown.current = false
  }
  return { ref, reset }
}
