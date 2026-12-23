import { useEffect, useState } from 'react'
import { shell, type ShellInfo } from '@/shared/lib/native/shell'

export function useShellInfo(): ShellInfo | null | undefined {
  const [info, setInfo] = useState<ShellInfo | null | undefined>(() => (shell() ? undefined : null))
  useEffect(() => {
    let live = true
    void shell()
      ?.info()
      .then((read) => live && setInfo(read))
    return () => {
      live = false
    }
  }, [])
  return info
}
