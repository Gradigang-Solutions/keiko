import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Label } from '@keiko/ui-web/components/label'
import { Check, Copy, Download } from 'lucide-react'
import { useState } from 'react'
import { RequiredDialog } from '@/shared/ui/dialogs/RequiredDialog'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { closeRecoveryKey, downloadRecoveryKey, useRecoveryKey } from '../hooks/useRecoveryKey'

export function RecoveryKeyDialog() {
  const t = useT()
  const key = useRecoveryKey()
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  if (key === null) return null
  const done = () => {
    setSaved(false)
    setCopied(false)
    closeRecoveryKey()
  }
  return (
    <RequiredDialog title={t('recoveryKey.title')} description={t('recoveryKey.body')}>
      <code
        dir="ltr"
        className="rounded-md border border-line bg-pane px-3 py-2.5 text-center font-mono text-body select-all"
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
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void downloadRecoveryKey(key, t('recoveryKey.file')).catch((error: unknown) =>
              reportFailure(t, error),
            )
          }
        >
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
    </RequiredDialog>
  )
}
