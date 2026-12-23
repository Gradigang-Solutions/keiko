import { isUnnamed, type SignedInAccount } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { FormError } from '@/shared/ui/forms/FormError'
import { useT } from '@/shared/hooks/i18n/useT'
import { Avatar, useRecoveryKeyShown } from '@/features/account'

export function ReadyStep({
  account,
  busy,
  error,
  again,
  onOpen,
}: {
  account: SignedInAccount
  busy: boolean
  error: string | null
  again: boolean
  onOpen: () => void
}) {
  const t = useT()
  const keyShown = useRecoveryKeyShown()
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2.5">
        <Avatar name={account.name} image={account.image} />
        <span className="flex min-w-0 flex-col">
          <span className="text-body font-medium break-words">
            {isUnnamed(account)
              ? t('appSignIn.readyUnnamed')
              : t('appSignIn.ready', { name: account.name })}
          </span>
          {account.email && (
            <span dir="ltr" className="truncate text-start text-ui text-ink-3">
              {account.email}
            </span>
          )}
        </span>
      </div>
      {error && <FormError>{error}</FormError>}
      {again && (
        <p role="status" className="text-ui text-ink-3">
          {t('appSignIn.again')}
        </p>
      )}
      <Button size="xl" disabled={busy || keyShown} onClick={onOpen}>
        {t('appSignIn.open')}
      </Button>
    </div>
  )
}
