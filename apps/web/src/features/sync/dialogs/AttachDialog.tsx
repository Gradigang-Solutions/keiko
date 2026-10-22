import type { MessageKey } from '@keiko/i18n'
import { ChoiceOption } from '@/components/dialogs/ChoiceOption'
import { RequiredDialog } from '@/components/dialogs/RequiredDialog'
import { useDevice } from '@/lib/device/DeviceContext'
import { useBusy } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useSync } from '@/lib/sync/context'

/** Signing in with changes here: merge them into the account's library, or use the account's. */
export function AttachDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const [busy, during] = useBusy()
  const choose = (merge: boolean) =>
    during(async () => {
      if (!merge) {
        await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
      }
      onClose()
      void sync.syncNow({ merge })
    })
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
