import {
  AccountGroup,
  DeleteAccountGroup,
  SignInMethodsGroup,
  SignedOutGroup,
} from '@/features/account'
import { useAccount } from '@/features/account'
import { useIsAdmin } from '@/features/admin'
import { DevicesGroup } from './DevicesGroup'
import { StorageGroup } from './StorageGroup'
import { SyncGroup } from './SyncGroup'
import { TroubleshootingGroup } from './TroubleshootingGroup'

export function SyncSettings() {
  const { signedIn, known } = useAccount()
  const admin = useIsAdmin()
  return (
    <>
      {known && (signedIn ? <AccountGroup /> : <SignedOutGroup />)}
      {signedIn && <StorageGroup />}
      {signedIn && <SignInMethodsGroup />}
      <SyncGroup signedIn={signedIn} />
      {signedIn && <DevicesGroup />}
      {signedIn && <TroubleshootingGroup />}
      {signedIn && admin.known && !admin.admin && <DeleteAccountGroup />}
    </>
  )
}
