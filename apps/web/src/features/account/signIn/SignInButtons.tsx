import { Button } from '@keiko/ui-web/components/button'
import { KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { hasPasskeys } from '@/lib/account/auth/startSignIn'
import { providers as loadProviders, type Provider } from '@/lib/account/auth/authClient'
import { useT } from '@/lib/i18n/useT'
import { providerNames, providerStyle } from './providers'

/** The passkey button, then one per provider the server offers. `compact` for a small dialog. */
export function SignInButtons({
  busy,
  compact = false,
  onPasskey,
  onProvider,
}: {
  busy: boolean
  compact?: boolean
  onPasskey: () => void
  onProvider: (provider: Provider) => void
}) {
  const t = useT()
  const available = useProviders()
  const size = compact ? 'default' : 'xl'
  return (
    <>
      {hasPasskeys() && (
        <Button
          size={size}
          className={compact ? undefined : 'w-full'}
          disabled={busy}
          onClick={onPasskey}
        >
          {!compact && <KeyRound />}
          {busy && !compact ? t('signIn.waiting') : t('signIn.passkey')}
        </Button>
      )}
      {available.map((provider) => {
        const { icon: Icon, tint } = providerStyle[provider]
        return (
          <Button
            key={provider}
            variant="outline"
            size={size}
            className={compact ? undefined : `w-full ${tint}`}
            disabled={busy}
            onClick={() => onProvider(provider)}
          >
            <Icon />
            {t('signIn.provider', { provider: providerNames[provider] })}
          </Button>
        )
      })}
    </>
  )
}

function useProviders() {
  const [available, setAvailable] = useState<Provider[]>([])
  useEffect(() => {
    loadProviders()
      .then(setAvailable)
      .catch(() => {})
  }, [])
  return available
}
