import { Button } from '@keiko/ui-web/components/button'
import { useT } from '@/shared/hooks/i18n/useT'
import { FormError } from '@/shared/ui/forms/FormError'

export function BrowserSignInButton({
  busy,
  error,
  onSignIn,
}: {
  busy: boolean
  error: string | null
  onSignIn: () => void
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2.5">
      <Button size="xl" className="w-full" disabled={busy} onClick={onSignIn}>
        {t('signIn.browser')}
      </Button>
      {error && <FormError>{error}</FormError>}
    </div>
  )
}
