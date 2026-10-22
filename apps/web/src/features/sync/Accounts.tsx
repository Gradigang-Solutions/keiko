import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { ChoiceOption } from '@/components/dialogs/ChoiceOption'
import { RequiredDialog } from '@/components/dialogs/RequiredDialog'
import { goToActiveAccount } from '@/lib/account/finishSignIn'
import { activateLibraryAccount } from '@/lib/account/switchAccount'
import { currentAccount } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useSync } from '@/lib/sync/context'
import { useAccount } from '@/lib/account/useAccount'
import { messageOf, useBusy } from '@/lib/errors'

export function AttachDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const [busy, during] = useBusy()
  const choose = (merge: boolean) =>
    during(
      async () => {
        if (!merge) {
          await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
        }
        onClose()
        void sync.syncNow({ merge })
      },
      (error) => toast.error(messageOf(error)),
    )
  const option = (merge: boolean, title: MessageKey, hint: MessageKey) => (
    <ChoiceOption
      title={t(title)}
      hint={t(hint)}
      disabled={busy}
      onSelect={() => void choose(merge)}
    />
  )
  return (
    <RequiredDialog
      title={t('attach.title')}
      description={t('attach.body', { count })}
      choices={
        <>
          {option(true, 'attach.merge', 'attach.mergeHint')}
          {option(false, 'attach.useAccount', 'attach.useAccountHint')}
        </>
      }
    />
  )
}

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
    during(
      async () => {
        if (!stay) return await goToActiveAccount(device)
        const synced = await activateLibraryAccount(device)
        onClose()
        if (synced) void sync.syncNow()
        else await sync.accountChanged()
      },
      (error) => toast.error(messageOf(error)),
    )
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
