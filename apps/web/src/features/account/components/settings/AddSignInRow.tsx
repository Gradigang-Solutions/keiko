import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { KeyRound } from 'lucide-react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { reportFailure, useBusy } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { hasPasskeys } from '@/shared/lib/account/auth/startSignIn'
import { useFreshSignIn } from '../../hooks/useFreshSignIn'
import { useProviders } from '../../hooks/useProviders'
import { addPasskey, linkProvider } from '../../lib/signInMethods'
import { providerNames, providerStyle } from '../signIn/providers'

export function AddSignInRow({
  linked,
  onAdded,
}: {
  linked: readonly string[]
  onAdded: () => void
}) {
  const t = useT()
  const fresh = useFreshSignIn()
  const [busy, during] = useBusy()
  useOpenWork(busy)
  const held = new Set(linked)
  const unlinked = useProviders().filter((provider) => !held.has(provider))
  const passkey = () =>
    during(async () => {
      if (!(await fresh.run(addPasskey))) return
      onAdded()
      toast.success(t('settings.passkeyAdded'))
    })
  return (
    <SettingRow label={t('settings.addSignIn')} description={t('settings.addSignInBody')}>
      <div className="flex flex-wrap gap-2">
        {hasPasskeys() && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void passkey()}>
            <KeyRound />
            {t('settings.addPasskey')}
          </Button>
        )}
        {unlinked.map((provider) => {
          const Icon = providerStyle[provider].icon
          return (
            <Button
              key={provider}
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void fresh
                  .run(() => linkProvider(provider))
                  .catch((error: unknown) => reportFailure(t, error))
              }
            >
              <Icon />
              {t('settings.linkProvider', { provider: providerNames[provider] })}
            </Button>
          )
        })}
      </div>
      {fresh.dialog}
    </SettingRow>
  )
}
