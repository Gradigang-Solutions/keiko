import { abortImport } from '@keiko/commands'
import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'

export function useAbortImport() {
  const { bus } = useDevice()
  const [busy, setBusy] = useState<string | null>(null)
  return {
    busy,
    abort: async (importId: string) => {
      setBusy(importId)
      try {
        await abortImport(bus, importId)
      } finally {
        setBusy(null)
      }
    },
  }
}
