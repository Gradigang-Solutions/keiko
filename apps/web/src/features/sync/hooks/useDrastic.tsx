import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useSync } from '@/shared/hooks/sync/useSync'
import { TypedConfirm } from '@/shared/ui/dialogs/TypedConfirm'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function useDrastic(onDone: () => void) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const [asking, setAsking] = useState<null | 'discard' | 'overwrite'>(null)
  const run = async (word: 'discard' | 'overwrite') => {
    try {
      if (word === 'discard') {
        await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
      } else {
        await bus.execute(
          'sync.remote.overwrite',
          { confirmation: 'overwrite' },
          { confirmed: true },
        )
      }
      setAsking(null)
      onDone()
      await sync.refresh()
      void sync.syncNow()
    } catch (error) {
      reportFailure(t, error)
    }
  }
  const dialog = asking && (
    <TypedConfirm
      word={asking}
      title={asking === 'discard' ? 'confirm.discardTitle' : 'confirm.overwriteTitle'}
      body={asking === 'discard' ? 'confirm.discardBody' : 'confirm.overwriteBody'}
      action={asking === 'discard' ? 'confirm.discardAction' : 'confirm.overwriteAction'}
      onConfirm={() => run(asking)}
      onCancel={() => setAsking(null)}
    />
  )
  return { ask: setAsking, dialog }
}
