import { useEffect, useReducer } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import type { Library } from '@/shared/lib/account/library'
import { onLibraryReload } from '../lib/openLibrary'

export function useOpenLibrary(): Library {
  const device = useDevice()
  const [, changed] = useReducer((n: number) => n + 1, 0)
  useEffect(() => onLibraryReload(changed), [])
  return device.library
}
