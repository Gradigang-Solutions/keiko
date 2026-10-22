import { AccountGroup, DeleteAccountGroup, SignedOutGroup } from '@/features/account'
import { useAccount } from '@/lib/account/useAccount'
import { DevicesGroup } from './DevicesGroup'
import { SyncGroup } from './SyncGroup'
import { TroubleshootingGroup } from './TroubleshootingGroup'

/** The sync section: the account, sync, devices and troubleshooting. */
export function SyncSettings() {
  const { signedIn, known } = useAccount()
  return (
    <>
      {known && (signedIn ? <AccountGroup /> : <SignedOutGroup />)}
      <SyncGroup signedIn={signedIn} />
      {signedIn && <DevicesGroup />}
      {signedIn && <TroubleshootingGroup />}
      {signedIn && <DeleteAccountGroup />}
    </>
  )
}
