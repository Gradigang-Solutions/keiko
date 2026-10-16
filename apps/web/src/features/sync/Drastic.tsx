import { useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useSync } from '@/lib/syncContext'
import { TypedConfirm } from '@/components/TypedConfirm'

/** The two ways out of a sync that can't go on: drop this device's changes, or the server's. */
export function useDrastic(onDone: () => void) {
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
      toast.error(error instanceof Error ? error.message : String(error))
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
