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
import { reportFailure } from '@/lib/errors'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'

/** It stays while a ceremony runs: by its end the browser may be signed in. */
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
            onClick={() => void offline().catch((error: unknown) => reportFailure(t, error))}
          >
            {t('signIn.offline')}
          </button>
        )}
      </DialogContent>
    </Dialog>
  )
}
