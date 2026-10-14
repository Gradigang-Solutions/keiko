import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useCallback, useState } from 'react'
import { SignInPanel, type SignInState } from './SignIn'
import { useT } from '@/lib/language'

/**
 * Signing in over the screen: to the open library's account (`signIn`), or another one (`add`).
 * While a ceremony runs it stays: by its end the browser may be signed in.
 */
export function SignInDialog({
  mode,
  onClose,
}: {
  mode: null | 'signIn' | 'add'
  onClose: () => void
}) {
  const t = useT()
  const [ceremony, setCeremony] = useState(false)
  const onSignInState = useCallback((state: SignInState) => setCeremony(state.busy), [])
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !ceremony && !open && onClose()}>
      <DialogContent className="max-w-md" showCloseButton={!ceremony}>
        <DialogHeader>
          <DialogTitle>{t(mode === 'add' ? 'switcher.addTitle' : 'signIn.title')}</DialogTitle>
          <DialogDescription>
            {t(mode === 'add' ? 'switcher.addBody' : 'signIn.body')}
          </DialogDescription>
        </DialogHeader>
        {mode !== null && <SignInPanel onDone={onClose} onState={onSignInState} />}
      </DialogContent>
    </Dialog>
  )
}
