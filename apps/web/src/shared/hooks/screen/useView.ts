import { useSyncExternalStore } from 'react'
import { readView, subscribeViews, type Views } from '@/shared/lib/screen/views'

export function useView<K extends keyof Views>(name: K): Views[K] {
  return useSyncExternalStore(subscribeViews, () => readView(name))
}
