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
import { useState, type ReactNode } from 'react'
import { useT } from '@/lib/language'

/** Stands in for the word in a message, to set it apart where it lands. */
export const WORD_MARK = '\u2063'

/**
 * A message saying which word to type, the word set apart as it's typed (it stays English in
 * every language, so in a sentence it's easy to read past).
 */
export function WithWord({ text, word }: { text: string; word: string }): ReactNode {
  const [before, after = ''] = text.split(WORD_MARK)
  return (
    <>
      {before}
      <code
        dir="ltr"
        className="rounded bg-pane px-1.5 py-0.5 font-mono text-[0.92em] font-medium text-ink-1"
      >
        {word}
      </code>
      {after}
    </>
  )
}

/** Asks for a typed word before dropping, replacing or removing history (sync.md §4, storage.md §7). */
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
  /** The body's other placeholders (`{when}`). */
  values?: Record<string, string>
  /** The confirming button's label: what it does (the title asks). */
  action: MessageKey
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
            onClick={() => {
              setBusy(true)
              void onConfirm().finally(() => setBusy(false))
            }}
          >
            {t(action)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
