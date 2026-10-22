import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { replaceRecoveryKey } from '@/lib/account/auth/passkeyAccount'
import { useDevice } from '@/lib/device/DeviceContext'
import { useFreshSignIn } from './useFreshSignIn'
import { ProfileDialog } from './profile/ProfileDialog'
import { showRecoveryKey } from './recoveryKey'
import { useAccount } from '@/lib/account/useAccount'
import { messageOf } from '@/lib/device/errors'

export function AccountSurfaces() {
  const device = useDevice()
  const fresh = useFreshSignIn()
  const { account } = useAccount()
  const [editing, setEditing] = useState(false)
  useUiAction('profileEditor.open', () => {
    if (account?.userId) setEditing(true)
  })
  useUiAction('recoveryKey.replace', () => {
    if (!account?.userId) return
    void fresh
      .run(replaceRecoveryKey)
      .then((key) => key && showRecoveryKey(key))
      .catch((error: unknown) => toast.error(messageOf(error)))
  })
  const name = account?.name || device.library.profile?.name || ''
  return (
    <>
      <ProfileDialog name={name} open={editing} onClose={() => setEditing(false)} />
      {fresh.dialog}
    </>
  )
}
