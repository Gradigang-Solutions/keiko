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
import { useT } from '@/shared/hooks/i18n/useT'
import { useBusy } from '@/shared/hooks/device/useRun'
import { WithWord, WORD_MARK } from './WithWord'

export function TypedConfirm({
  word,
  title,
  body,
  values,
  action,
  onConfirm,
  onCancel,
}: {
  word: 'discard' | 'overwrite' | 'replace' | 'remove'
  title: MessageKey
  body: MessageKey
  values?: Record<string, string>
  action: MessageKey
  onConfirm: () => Promise<void>
  onCancel: () => void
}) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const [busy, during] = useBusy()
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription>
            <WithWord text={t(body, { ...values, word: WORD_MARK })} word={word} />
          </DialogDescription>
        </DialogHeader>
        <Input
          dir="ltr"
          placeholder={word}
          aria-label={word}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            {t('confirm.cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={typed.trim() !== word || busy}
            onClick={() => void during(onConfirm)}
          >
            {t(action)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
