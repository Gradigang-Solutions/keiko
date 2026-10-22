import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { Row } from '@/components/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { LibraryNameRow } from '@/features/library'
import { useT } from '@/lib/i18n/useT'
import { SignInDialog } from '../signIn/SignInDialog'

export function SignedOutGroup() {
  const t = useT()
  const [signingIn, setSigningIn] = useState(false)
  return (
    <SettingsGroup title={t('settings.group.account')}>
      <LibraryNameRow />
      <Row label={t('settings.signedOut')} description={t('settings.signedOutBody')}>
        <Button size="sm" onClick={() => setSigningIn(true)}>
          {t('signIn.title')}
        </Button>
      </Row>
      <SignInDialog mode={signingIn ? 'signIn' : null} onClose={() => setSigningIn(false)} />
    </SettingsGroup>
  )
}
