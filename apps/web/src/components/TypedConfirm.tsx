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
import { useT } from '@/lib/language'

/** Asks for a typed word before dropping or replacing history (sync.md §8, storage.md §11). */
export function TypedConfirm({
  word,
  title,
  body,
  onConfirm,
  onCancel,
}: {
  word: 'discard' | 'overwrite' | 'replace'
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
