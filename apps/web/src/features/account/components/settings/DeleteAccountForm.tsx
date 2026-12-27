import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { DialogFooter } from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'

export function DeleteAccountForm({
  word,
  busy,
  exporting,
  onExport,
  onCancel,
  onRemove,
}: {
  word: string
  busy: boolean
  exporting: boolean
  onExport: () => void
  onCancel: () => void
  onRemove: (keep: boolean) => void
}) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const [keep, setKeep] = useState(true)
  return (
    <>
      <label className="flex items-start gap-2.5 text-body">
        <Checkbox
          className="mt-0.5"
          checked={keep}
          onCheckedChange={(state) => setKeep(state === true)}
        />
        <span className="flex flex-col gap-0.5">
          {t('settings.deleteAccountKeep')}
          <span className="text-ui text-ink-3">{t('settings.deleteAccountKeepBody')}</span>
        </span>
      </label>
      {!keep && (
        <div className="flex flex-col items-start gap-2.5 rounded-lg border border-red/30 bg-red/5 px-3.5 py-3 text-ui text-ink-2">
          <span className="flex gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red" />
            {t('settings.deleteAccountWarning')}
          </span>
          <Button variant="outline" size="sm" disabled={exporting} onClick={onExport}>
            {exporting && <LoaderCircle className="animate-spin" />}
            {t(exporting ? 'settings.exporting' : 'settings.deleteAccountExport')}
          </Button>
        </div>
      )}
      <Input
        dir="ltr"
        placeholder={word}
        aria-label={word}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button
          variant="destructive"
          disabled={typed.trim() !== word || busy || exporting}
          onClick={() => onRemove(keep)}
        >
          {t('settings.deleteAccount')}
        </Button>
      </DialogFooter>
    </>
  )
}
