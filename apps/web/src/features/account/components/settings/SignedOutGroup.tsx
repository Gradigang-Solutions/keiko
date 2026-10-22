import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { LibraryNameRow } from '@/features/library'
import { useT } from '@/shared/hooks/i18n/useT'
import { SignInDialog } from '../signIn/SignInDialog'

export function SignedOutGroup() {
  const t = useT()
  const [signingIn, setSigningIn] = useState(false)
  return (
    <SettingsGroup title={t('settings.group.account')}>
      <LibraryNameRow />
      <SettingRow label={t('settings.signedOut')} description={t('settings.signedOutBody')}>
        <Button size="sm" onClick={() => setSigningIn(true)}>
          {t('signIn.title')}
        </Button>
      </SettingRow>
      <SignInDialog mode={signingIn ? 'signIn' : null} onClose={() => setSigningIn(false)} />
    </SettingsGroup>
  )
}
