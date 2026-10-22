import { useEffect, useState } from 'react'
import { ChoiceOption } from '@/shared/ui/dialogs/ChoiceOption'
import { RequiredDialog } from '@/shared/ui/dialogs/RequiredDialog'
import { goToActiveAccount } from '@/shared/lib/account/finishSignIn'
import { activateLibraryAccount } from '@/shared/lib/account/switchAccount'
import { currentAccount } from '@/shared/lib/account/auth/sessions'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSync } from '@/shared/lib/sync/context'
import { useAccount } from '@/shared/hooks/useAccount'
import { useBusy } from '@/shared/lib/device/errors'

export function AnotherAccountDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const { account } = useAccount()
  const [active, setActive] = useState<string | null>(null)
  const [busy, during] = useBusy()
  useEffect(() => {
    currentAccount()
      .then((current) => setActive(current?.name ?? null))
      .catch(() => {})
  }, [])
  const library = account?.name || device.library.profile?.name || t('shell.device')
  const choose = (stay: boolean) =>
    during(async () => {
      if (!stay) return await goToActiveAccount(device)
      const synced = await activateLibraryAccount(device)
      onClose()
      if (synced) void sync.syncNow()
      else await sync.accountChanged()
    })
  const option = (stay: boolean, title: string, hint: string) => (
    <ChoiceOption
      title={title}
      titleDir="auto"
      hint={hint}
      disabled={busy}
      onSelect={() => void choose(stay)}
    />
  )
  return (
    <RequiredDialog
      title={t('anotherAccount.title')}
      description={t('anotherAccount.body', { library, active: active ?? '…' })}
      choices={
        <>
          {option(
            true,
            t('anotherAccount.stay', { library }),
            t('anotherAccount.stayHint', { library }),
          )}
          {active !== null &&
            option(false, t('anotherAccount.leave', { active }), t('anotherAccount.leaveHint'))}
        </>
      }
    />
  )
}
