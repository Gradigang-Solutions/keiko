import { useSyncExternalStore } from 'react'

// Tailwind's `sm` breakpoint.
const query = '(max-width: 639.98px)'

const phone = () => window.matchMedia(query)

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
