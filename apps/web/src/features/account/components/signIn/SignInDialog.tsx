import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useCallback, useState } from 'react'
import { openNewLibrary } from '@/shared/lib/account/switchAccount'
import type { SignInState } from './SignInForm'
import { SignInPanel } from './SignInPanel'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'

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
      <DialogContent showCloseButton={!ceremony}>
        <DialogHeader>
          <DialogTitle>{t(mode === 'add' ? 'switcher.addTitle' : 'signIn.title')}</DialogTitle>
          <DialogDescription>
            {t(mode === 'add' ? 'switcher.addBody' : 'signIn.body')}
          </DialogDescription>
        </DialogHeader>
        {mode !== null && (
          <SignInPanel onDone={onClose} onState={onSignInState} recovery={mode !== 'add'} />
        )}
        {mode === 'add' && state.view === 'main' && !ceremony && (
          <TextLink
            tone="muted"
            className="justify-self-center"
            onClick={() => void offline().catch((error: unknown) => reportFailure(t, error))}
          >
            {t('signIn.offline')}
          </TextLink>
        )}
      </DialogContent>
    </Dialog>
  )
}
