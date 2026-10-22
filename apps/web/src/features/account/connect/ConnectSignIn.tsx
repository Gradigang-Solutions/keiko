import { hasPasskeys } from '@/lib/account/auth/startSignIn'
import type { ConnectingApp } from './connecting'
import { useT } from '@/lib/i18n/useT'
import { SignInButtons } from '../signIn/SignInButtons'
import type { Connect } from './useConnect'

export function ConnectSignIn({ app, connect }: { app: ConnectingApp; connect: Connect }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2.5">
      <p className="mb-1.5 text-lead text-ink-2">{t('connect.signIn', { app: app.name })}</p>
      <SignInButtons
        busy={connect.busy}
        onPasskey={connect.passkey}
        onProvider={connect.provider}
      />
      <p className="mt-1.5 text-ui text-ink-3">{t('connect.noAccount')}</p>
      {hasPasskeys() && (
        <p className="text-ui text-ink-3">
          {t('connect.lostPasskey')}{' '}
          <a href="/" className="text-brand-text underline-offset-4 hover:underline">
            {t('connect.openKeiko')}
          </a>
        </p>
      )}
    </div>
  )
}
