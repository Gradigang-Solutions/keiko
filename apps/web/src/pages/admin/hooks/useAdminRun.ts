import type { CommandId } from '@keiko/commands'
import { useCallback } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function useAdminRun(after: () => void) {
  const t = useT()
  const { bus } = useDevice()
  return useCallback(
    <K extends CommandId>(...call: Parameters<typeof bus.execute<K>>) => {
      bus
        .execute(...call)
        .then(after)
        .catch((error: unknown) => reportFailure(t, error))
    },
    [bus, t, after],
  )
}
