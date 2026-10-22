import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { replaceRecoveryKey } from '../lib/passkeyAccount'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useFreshSignIn } from '../hooks/useFreshSignIn'
import { ProfileDialog } from './ProfileDialog'
import { showRecoveryKey } from '../hooks/useRecoveryKey'
import { useAccount } from '../hooks/useAccount'
import { messageOf } from '@/shared/lib/errors'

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
