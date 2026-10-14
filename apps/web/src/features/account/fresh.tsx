import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useState, type ReactNode } from 'react'
import {
  deviceSessions,
  hasPasskeys,
  makeActive,
  providers as loadProviders,
  signInWithPasskey,
  signInWithProvider,
  type Provider,
} from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { providerStyle } from './providerIcons'
import { providerNames } from './SignIn'

/** The server's answer when an action needs a sign-in under 10 minutes old. */
const needsFreshSignIn = (error: unknown) =>
  error instanceof Error && /sign in again/i.test(error.message)

/**
 * Runs actions that need a fresh sign-in (deleting the account, a new recovery key): when the
 * server asks for one, "Confirm it's you" signs in again (a passkey, or the account's provider,
 * which leaves the page: the action is then tried again by hand) and the action runs again.
 */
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [available, setAvailable] = useState<Provider[]>([])
  useEffect(() => {
    if (!pending) return
    setError(null)
    loadProviders()
      .then(setAvailable)
      .catch(() => {})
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

  const withPasskey = async () => {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      const account = await signInWithPasskey()
      if (!account) return
      // The library's account stays the active one: another account's passkey doesn't count.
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
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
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
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('fresh.title')}</DialogTitle>
          <DialogDescription>{t('fresh.body')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {hasPasskeys() && (
            <Button disabled={busy} onClick={() => void withPasskey()}>
              {t('signIn.passkey')}
            </Button>
          )}
          {available.map((provider) => {
            const { icon: Icon } = providerStyle[provider]
            return (
              <Button
                key={provider}
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void signInWithProvider(provider).catch((failure: unknown) =>
                    setError(failure instanceof Error ? failure.message : String(failure)),
                  )
                }
              >
                <Icon />
                {t('signIn.provider', { provider: providerNames[provider] })}
              </Button>
            )
          })}
          {error && (
            <p role="alert" className="text-[12.5px] text-red">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
  return { run, dialog }
}
