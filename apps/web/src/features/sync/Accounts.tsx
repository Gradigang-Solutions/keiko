import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { ChoiceOption } from '@/components/dialogs/ChoiceOption'
import { RequiredDialog } from '@/components/dialogs/RequiredDialog'
import { activateLibraryAccount, goToActiveAccount } from '@/features/account'
import { currentAccount } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { useSync } from '@/lib/syncContext'

export function AttachDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const [busy, setBusy] = useState(false)
  const choose = async (merge: boolean) => {
    setBusy(true)
    try {
      if (!merge) {
        await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
      }
      onClose()
      void sync.syncNow({ merge })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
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
  const account = useQuery('account.get', undefined)
  const [active, setActive] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    currentAccount()
      .then((current) => setActive(current?.name ?? null))
      .catch(() => {})
  }, [])
  const library = account?.name || device.library.profile?.name || t('shell.device')
  const choose = async (stay: boolean) => {
    setBusy(true)
    try {
      if (!stay) return await goToActiveAccount(device)
      const synced = await activateLibraryAccount(device)
      onClose()
      if (synced) void sync.syncNow()
      else await sync.accountChanged()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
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
