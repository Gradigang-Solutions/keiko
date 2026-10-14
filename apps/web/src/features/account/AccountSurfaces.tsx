import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { replaceRecoveryKey } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useRead } from '@/lib/read'
import { useFreshSignIn } from './fresh'
import { ProfileDialog } from './ProfileDialog'
import { showRecoveryKey } from './recoveryKey'

/**
 * The account's dialogs over any screen (Settings, the palette): Edit profile, and a new
 * recovery key, after a fresh sign-in that says it's you.
 */
export function AccountSurfaces() {
  const device = useDevice()
  const fresh = useFreshSignIn()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [editing, setEditing] = useState(false)
  useUiAction('profileEditor.open', () => {
    if (account?.userId) setEditing(true)
  })
  useUiAction('recoveryKey.replace', () => {
    if (!account?.userId) return
    void fresh
      .run(replaceRecoveryKey)
      .then((key) => key && showRecoveryKey(key))
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : String(error)),
      )
  })
  const name = account?.name || device.library.profile?.name || ''
  return (
    <>
      <ProfileDialog name={name} open={editing} onClose={() => setEditing(false)} />
      {fresh.dialog}
    </>
  )
}
