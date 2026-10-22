import { AccountGroup, DeleteAccountGroup, SignedOutGroup } from '@/features/account'
import { useAccount } from '@/shared/hooks/useAccount'
import { DevicesGroup } from './DevicesGroup'
import { SyncGroup } from './SyncGroup'
import { TroubleshootingGroup } from './TroubleshootingGroup'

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
