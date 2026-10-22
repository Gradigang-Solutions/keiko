import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useSync } from '@/lib/sync/context'
import { TypedConfirm } from '@/components/dialogs/TypedConfirm'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

/** The typed confirmation before Download (discard) or Upload (overwrite), and the run. */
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
