import { useSyncExternalStore } from 'react'

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', listener)
      return () => media.removeEventListener('change', listener)
    },
    () => window.matchMedia(query).matches,
  )
}

// Tailwind's `sm` and `lg` breakpoints.
export const usePhone = () => useMedia('(max-width: 639.98px)')
export const useNarrow = () => useMedia('(max-width: 1023.98px)')
