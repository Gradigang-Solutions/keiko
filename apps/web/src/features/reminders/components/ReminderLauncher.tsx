import { useRouter, useSearch } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useStartReview } from '@/features/review'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { switchAccount } from '@/shared/lib/account/switchAccount'

/**
 * A tapped reminder opens `/?reminder=<account>`: its review, after switching to that account's
 * library, which reloads on the same address. One of the phone's own opens `/?library=<id>`, and
 * `useReminderTaps` does the switching.
 */
export function ReminderLauncher() {
  const device = useDevice()
  const router = useRouter()
  const startReview = useStartReview()
  const t = useT()
  const { reminder, library } = useSearch({ strict: false }) as {
    reminder?: string
    library?: string
  }

  useEffect(() => {
    if (!reminder && !library) return
    if (library ? library === device.library.id : reminder === device.library.accountId) {
      void router
        .navigate({ to: '/', search: {}, replace: true })
        .then(() => startReview({ scope: { kind: 'all' } }))
      return
    }
    if (!reminder) return
    device.registry
      .forAccount(reminder)
      .then((other) =>
        other ? switchAccount(device, other) : router.navigate({ to: '/', replace: true }),
      )
      .catch((error: unknown) => reportFailure(t, error))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per reminder opened
  }, [reminder, library])

  return null
}
