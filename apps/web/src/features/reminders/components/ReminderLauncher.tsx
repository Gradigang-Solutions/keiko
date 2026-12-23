import { useRouter, useSearch } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useShowReview, useStartReview } from '@/features/review'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import { shell } from '@/shared/lib/native/shell'

/**
 * A tapped reminder opens `/?reminder=<account>`: its review, after switching to that account's
 * library, which reloads on the same address.
 */
export function ReminderLauncher() {
  const device = useDevice()
  const router = useRouter()
  const startReview = useStartReview()
  const showReview = useShowReview()
  const t = useT()
  const { reminder, library } = useSearch({ strict: false }) as {
    reminder?: string
    library?: string
  }

  useEffect(() => {
    if (library && shell()) {
      if (library === device.library.id) {
        void router.navigate({ to: '/', search: {}, replace: true }).then(showReview)
      }
      return
    }
    if (!reminder) return
    if (reminder === device.library.accountId) {
      void router
        .navigate({ to: '/', search: {}, replace: true })
        .then(() => startReview({ scope: { kind: 'all' } }))
      return
    }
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
