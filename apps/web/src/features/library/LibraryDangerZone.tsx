import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useAccount } from '@/lib/account/useAccount'
import { useT } from '@/lib/i18n/useT'
import { useOpenLibrary } from '@/lib/account/openLibrary'
import { CleanUpRow } from './CleanUpRow'
import { RemoveLibraryRow } from './RemoveLibraryRow'
import { ReplaceLibraryRow } from './ReplaceLibraryRow'
import { VersionsRow } from './VersionsRow'

export function LibraryDangerZone() {
  const t = useT()
  const { signedIn, known } = useAccount()
  const library = useOpenLibrary()
  if (!known) return null
  return (
    <SettingsGroup title={t('settings.group.danger')} tone="danger">
      <ReplaceLibraryRow signedIn={signedIn} />
      <VersionsRow signedIn={signedIn} />
      <CleanUpRow />
      {!signedIn && library.accountId === null && <RemoveLibraryRow />}
    </SettingsGroup>
  )
}
