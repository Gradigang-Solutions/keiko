import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useCallback, useState } from 'react'
import { openNewLibrary } from './flow'
import { SignInPanel, type SignInState } from './SignIn'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'

/**
 * Signing in over the screen: to the open library's account (`signIn`), or another one (`add`),
 * which can also be a new library without an account ("Use offline", as on the first screen).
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
  const device = useDevice()
  const [state, setState] = useState<SignInState>({ view: 'main', busy: false })
  const ceremony = state.busy
  const onSignInState = useCallback((next: SignInState) => setState(next), [])
  const offline = async () => {
    // Numbered after the libraries without an account already here.
    const local = (await device.registry.list()).filter((library) => library.accountId === null)
    await openNewLibrary(device, t('library.numbered', { n: local.length + 1 }))
  }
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
        {mode === 'add' && state.view === 'main' && !ceremony && (
          <button
            type="button"
            className="self-center text-[13.5px] text-ink-3 underline-offset-4 hover:text-ink-1 hover:underline"
            onClick={() => void offline().catch(console.error)}
          >
            {t('signIn.offline')}
          </button>
        )}
      </DialogContent>
    </Dialog>
  )
}
