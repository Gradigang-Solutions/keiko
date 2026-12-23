import { useShellInfo } from '@/shared/hooks/device/useShellInfo'

export function useServerMissing(): boolean | undefined {
  const info = useShellInfo()
  return info === undefined ? undefined : info?.server === null
}
