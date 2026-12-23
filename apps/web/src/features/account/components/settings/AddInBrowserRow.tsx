import { Button } from '@keiko/ui-web/components/button'
import { useEffect } from 'react'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Shell } from '@/shared/lib/native/shell'
import { SettingRow } from '@/shared/ui/SettingRow'
import { RETURN_PATH } from '../../lib/signInMethods'

export function AddInBrowserRow({ app, onReturn }: { app: Shell; onReturn: () => void }) {
  const t = useT()
  const [busy, during] = useBusy()
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') onReturn()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [onReturn])
  return (
    <SettingRow label={t('settings.addSignIn')} description={t('settings.addSignInBody')}>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() =>
          void during(() => app.openBrowser({ url: `${location.origin}${RETURN_PATH}` }))
        }
      >
        {t('settings.addSignInBrowser')}
      </Button>
    </SettingRow>
  )
}
