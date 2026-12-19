import {
  AccountGroup,
  DeleteAccountGroup,
  SignInMethodsGroup,
  SignedOutGroup,
} from '@/features/account'
import { useAccount } from '@/features/account'
import { DevicesGroup } from './DevicesGroup'
import { StorageGroup } from './StorageGroup'
import { SyncGroup } from './SyncGroup'
import { TroubleshootingGroup } from './TroubleshootingGroup'

export function SyncSettings() {
  const { signedIn, known } = useAccount()
  return (
    <>
      {known && (signedIn ? <AccountGroup /> : <SignedOutGroup />)}
      {signedIn && <StorageGroup />}
      {signedIn && <SignInMethodsGroup />}
      <SyncGroup signedIn={signedIn} />
      {signedIn && <DevicesGroup />}
      {signedIn && <TroubleshootingGroup />}
      {signedIn && <DeleteAccountGroup />}
    </>
  )
}
