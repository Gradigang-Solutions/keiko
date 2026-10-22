import type { CommandId } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useCallback, useState } from 'react'
import { useDevice } from './DeviceContext'
import { useT } from '@/shared/hooks/i18n/useT'

export function reportFailure(t: (key: MessageKey) => string, error: unknown) {
  console.error(error)
  toast.error(t('error.failed'))
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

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

export function useRunAndClose(close: () => void): ReturnType<typeof useRun> {
  const run = useRun()
  return (...call) => {
    close()
    run(...call)
  }
}

export function useBusy() {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const during = useCallback(
    async (
      work: () => Promise<unknown>,
      failed: (error: unknown) => void = (error) => reportFailure(t, error),
    ) => {
      setBusy(true)
      try {
        await work()
      } catch (error) {
        failed(error)
      } finally {
        setBusy(false)
      }
    },
    [t],
  )
  return [busy, during] as const
}
