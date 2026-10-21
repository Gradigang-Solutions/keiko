import type { CommandId } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useCallback } from 'react'
import { useDevice } from './deviceContext'
import { useT } from './language'

export function reportFailure(t: (key: MessageKey) => string, error: unknown) {
  console.error(error)
  toast.error(t('error.failed'))
}

/** Runs a command for the user: a failure shows a toast. */
export function useRun() {
  const t = useT()
  const { bus } = useDevice()
  return useCallback(
    <K extends CommandId>(...call: Parameters<typeof bus.execute<K>>) => {
      bus.execute(...call).catch((error: unknown) => reportFailure(t, error))
    },
    [bus, t],
  )
}
