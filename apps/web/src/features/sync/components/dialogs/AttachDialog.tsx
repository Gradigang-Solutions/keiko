import type { MessageKey } from '@keiko/i18n'
import { ChoiceOption } from '@/shared/ui/dialogs/ChoiceOption'
import { RequiredDialog } from '@/shared/ui/dialogs/RequiredDialog'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSync } from '@/shared/hooks/sync/useSync'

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
