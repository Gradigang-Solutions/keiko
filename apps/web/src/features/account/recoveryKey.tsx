import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Label } from '@keiko/ui-web/components/label'
import { Check, Copy, Download } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useT } from '@/lib/language'

/**
 * A recovery key waiting to be saved: made after the account is recorded, shown by the app
 * whatever screen is on (the sign-in screen is gone by then), until the user says it's saved.
 * Kept in memory only: a reload loses it, and a new one comes from Settings.
 */
let pending: string | null = null
/** What follows once the key is saved (reloading into the account's library). */
let after: (() => void) | undefined
const listeners = new Set<() => void>()

function set(key: string | null) {
  pending = key
  for (const listener of listeners) listener()
}

/** Shows a new recovery key, once; `then` runs when the user has saved it. */
export const showRecoveryKey = (key: string, then?: () => void) => {
  after = then
  set(key)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether a recovery key is waiting to be saved. */
export const useRecoveryKeyShown = () => useSyncExternalStore(subscribe, () => pending !== null)

/**
 * The recovery key to save, over everything: it can't be dismissed (Escape, a click outside)
 * until the user says it's saved.
 */
export function RecoveryKeyDialog() {
  const t = useT()
  const key = useSyncExternalStore(subscribe, () => pending)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  if (key === null) return null
  const download = () => {
    const blob = new Blob([`${t('recoveryKey.file')}\n\n${key}\n`], { type: 'text/plain' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'keiko-recovery-key.txt'
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const done = () => {
    setSaved(false)
    setCopied(false)
    set(null)
    const next = after
    after = undefined
    next?.()
  }
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal">
            {t('recoveryKey.title')}
          </DialogTitle>
          <DialogDescription>{t('recoveryKey.body')}</DialogDescription>
        </DialogHeader>
        <code
          dir="ltr"
          className="rounded-md border border-line bg-pane px-3 py-2.5 text-center font-mono text-[14px] select-all"
        >
          {key}
        </code>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(key).then(() => setCopied(true))
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? t('recoveryKey.copied') : t('recoveryKey.copy')}
          </Button>
          <Button variant="outline" size="sm" onClick={download}>
            <Download />
            {t('recoveryKey.download')}
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="key-saved"
            checked={saved}
            onCheckedChange={(state) => setSaved(state === true)}
          />
          <Label htmlFor="key-saved">{t('recoveryKey.saved')}</Label>
        </div>
        <Button disabled={!saved} onClick={done}>
          {t('recoveryKey.continue')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
