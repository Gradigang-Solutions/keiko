import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Label } from '@keiko/ui-web/components/label'
import { FormError } from '@/shared/ui/forms/FormError'
import { useT } from '@/shared/hooks/i18n/useT'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'

export function RecoverForm({
  busy,
  error,
  recoveryKey,
  onChange,
  onRecover,
  onBack,
}: {
  busy: boolean
  error: string | null
  recoveryKey: string
  onChange: (recoveryKey: string) => void
  onRecover: (key: string) => void
  onBack: () => void
}) {
  const t = useT()
  useOpenWork(recoveryKey !== '')
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onRecover(recoveryKey.trim())
      }}
    >
      <div className="flex flex-col gap-1.5">
        <h2 className="font-serif text-2xl">{t('recover.title')}</h2>
        <p className="text-ink-3">{t('recover.body')}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="recovery-key">{t('recover.field')}</Label>
        <Input
          id="recovery-key"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          value={recoveryKey}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error && <FormError>{error}</FormError>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || recoveryKey.trim() === ''}>
          {t('recover.submit')}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>
          {t('recover.back')}
        </Button>
      </div>
    </form>
  )
}
