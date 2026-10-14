import { useSyncExternalStore } from 'react'

/** Phone width (Tailwind's `sm` breakpoint): where screens take their mobile layout. */
const query = '(max-width: 639.98px)'

const phone = () => window.matchMedia(query)

/** Whether the window is phone-width, following resizes and rotations. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = phone()
      media.addEventListener('change', listener)
      return () => media.removeEventListener('change', listener)
    },
    () => phone().matches,
  )
}
