import type { MessageKey } from '@keiko/i18n'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { activateLibraryAccount, goToActiveAccount } from '@/features/account'
import { currentAccount } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { useSync } from '@/lib/syncContext'

/** A library made without an account meets an account that has one (server.md §3.4). */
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
    <button
      type="button"
      disabled={busy}
      onClick={() => void choose(merge)}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span className="text-[14px] font-semibold">{t(title)}</span>
      <span className="text-[13px] text-ink-3">{t(hint)}</span>
    </button>
  )
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t('attach.title')}</DialogTitle>
          <DialogDescription>{t('attach.body', { count })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {option(true, 'attach.merge', 'attach.mergeHint')}
          {option(false, 'attach.useAccount', 'attach.useAccountHint')}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The browser's active account isn't this library's (the server refused a sync: server.md
 * §3.4), say after switching libraries offline. Nothing syncs until the user picks: this
 * library's account, or the active account's library.
 */
export function AnotherAccountDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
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
    <button
      type="button"
      disabled={busy}
      onClick={() => void choose(stay)}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span dir="auto" className="text-[14px] font-semibold">
        {title}
      </span>
      <span className="text-[13px] text-ink-3">{hint}</span>
    </button>
  )
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t('anotherAccount.title')}</DialogTitle>
          <DialogDescription>
            {t('anotherAccount.body', { library, active: active ?? '…' })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {option(
            true,
            t('anotherAccount.stay', { library }),
            t('anotherAccount.stayHint', { library }),
          )}
          {active !== null &&
            option(false, t('anotherAccount.leave', { active }), t('anotherAccount.leaveHint'))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
