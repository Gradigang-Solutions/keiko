import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useSync } from '@/lib/syncContext'

/** Asks for a typed word before dropping or replacing history (sync.md §8). */
export function TypedConfirm({
  word,
  title,
  body,
  onConfirm,
  onCancel,
}: {
  word: 'discard' | 'overwrite'
  title: MessageKey
  body: MessageKey
  onConfirm: () => Promise<void>
  onCancel: () => void
}) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription>{t(body, { word })}</DialogDescription>
        </DialogHeader>
        <Input dir="ltr" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            {t('confirm.cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={typed.trim() !== word || busy}
            onClick={() => {
              setBusy(true)
              void onConfirm().finally(() => setBusy(false))
            }}
          >
            {t(title)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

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
      onConfirm={() => run(asking)}
      onCancel={() => setAsking(null)}
    />
  )
  return { ask: setAsking, dialog }
}
