import { useEffect } from 'react'
import { holdWork } from '@/shared/lib/screen/openWork'

export function useOpenWork(open: boolean) {
  useEffect(() => (open ? holdWork() : undefined), [open])
}
