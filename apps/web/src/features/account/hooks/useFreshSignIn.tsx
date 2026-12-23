import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useState, type ReactNode } from 'react'
import { deviceSessions, makeActive } from '@/shared/lib/account/auth/sessions'
import { needsFreshSignIn } from '@/shared/lib/account/auth/authClient'
import { signInWithPasskey, signInWithProvider } from '@/shared/lib/account/auth/startSignIn'
import { FormError } from '@/shared/ui/forms/FormError'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'
import { BrowserSignInButton } from '../components/signIn/BrowserSignInButton'
import { SignInButtons } from '../components/signIn/SignInButtons'
import { messageOf } from '@/shared/lib/errors'
import { useBusy } from '@/shared/hooks/device/useRun'
import { signInWithBrowser } from '@/shared/lib/native/browserSignIn'
import { shell } from '@/shared/lib/native/shell'

/** A provider's sign-in leaves the page: the action is then tried again by hand. */
export function useFreshSignIn(): {
  run: <T>(action: () => Promise<T>) => Promise<T | undefined>
  dialog: ReactNode
} {
  const t = useT()
  const device = useDevice()
  const [pending, setPending] = useState<{
    action: () => Promise<unknown>
    done: (value: unknown) => void
    fail: (error: unknown) => void
  } | null>(null)
  const [busy, during] = useBusy()
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (pending) setError(null)
  }, [pending])

  const run = <T,>(action: () => Promise<T>) =>
    action().catch(
      (failure: unknown) =>
        new Promise<T | undefined>((resolve, reject) => {
          if (!needsFreshSignIn(failure)) {
            reject(failure)
            return
          }
          setPending({
            action,
            done: (value) => resolve(value as T),
            fail: reject,
          })
        }),
    )

  const withPasskey = () => {
    if (!pending) return
    setError(null)
    return during(
      async () => {
        const account = await signInWithPasskey()
        if (!account) return
        // Another account's passkey doesn't count.
        if (account.userId !== device.library.accountId) {
          const own = (await deviceSessions()).find(
            (session) => session.account.userId === device.library.accountId,
          )
          if (own) await makeActive(own.token)
          setError(t('fresh.otherAccount'))
          return
        }
        const value = await pending.action()
        pending.done(value)
        setPending(null)
      },
      (failure) => setError(messageOf(failure)),
    )
  }

  const inBrowser = shell() !== null
  const withBrowser = () => {
    setError(null)
    void during(signInWithBrowser, (failure) => setError(messageOf(failure)))
  }

  const dialog = (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (open || busy) return
        pending?.done(undefined)
        setPending(null)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('fresh.title')}</DialogTitle>
          <DialogDescription>{t(inBrowser ? 'fresh.bodyBrowser' : 'fresh.body')}</DialogDescription>
        </DialogHeader>
        {inBrowser ? (
          <BrowserSignInButton busy={busy} error={error} onSignIn={withBrowser} />
        ) : (
          <div className="flex flex-col gap-2">
            <SignInButtons
              compact
              busy={busy}
              onPasskey={() => void withPasskey()}
              onProvider={(provider) =>
                void signInWithProvider(provider).catch((failure: unknown) =>
                  setError(messageOf(failure)),
                )
              }
            />
            {error && <FormError>{error}</FormError>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
  return { run, dialog }
}
