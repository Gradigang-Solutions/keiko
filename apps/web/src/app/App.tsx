import type { RebuildProgress } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { toast, Toaster } from '@keiko/ui-web/components/sonner'
import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { NameStepDialog, RecoveryKeyDialog } from '@/features/account'
import { ConnectPage } from '@/pages/ConnectPage'
import { SignInPage } from '@/pages/SignInPage'
import { isAnotherLibrary } from '@/lib/account/finishSignIn'
import { finishUnderway, resumeSession } from '@/lib/account/resume'
import { connecting, onStartProgress, OpenElsewhere, router, starting, takeOver } from './boot'
import type { WebDevice } from './device'
import { DeviceContext } from '@/lib/device/DeviceContext'
import { LanguageFromSettings, LanguageProvider } from '@/lib/i18n/LanguageProvider'
import { useT } from '@/lib/i18n/useT'
import { ActivityCue } from '@/components/ActivityCue'
import { UndoToasts } from '@/components/UndoToasts'
import { LongChangesProvider } from '@/components/LongChange'
import { usePhone } from '@/lib/screen/usePhone'
import { Rebuilding, SplashUntilDrawn } from './Rebuilding'
import { SyncScreens } from '@/features/sync'
import { SyncContext } from '@/lib/sync/context'
import { createSyncController } from '@/lib/sync/controller'
import { useNeedsOnboarding } from '@/features/onboarding'
import { OnboardingPage } from '@/pages/OnboardingPage'
import { useAppearanceFromSettings } from '@/theme/appearance'
import { ThemeContext, useThemeFromSettings } from '@/theme/theme'
import { useAccount } from '@/lib/account/useAccount'
import { messageOf } from '@/lib/device/errors'

export function App() {
  const [device, setDevice] = useState<WebDevice | null>(null)
  const [progress, setProgress] = useState<RebuildProgress | null>(null)
  const [failure, setFailure] = useState<unknown>(null)

  useEffect(() => {
    let live = true
    const stopProgress = onStartProgress(setProgress)
    starting
      .then((started) => live && setDevice(started))
      .catch((error: unknown) => {
        if (!(error instanceof OpenElsewhere)) console.error(error)
        if (live) setFailure(error)
      })
    return () => {
      live = false
      stopProgress()
    }
  }, [])

  useEffect(() => {
    if (device && import.meta.env.DEV) Object.assign(globalThis, { keiko: device })
  }, [device])

  // Until the library opens, its language setting can't be read: the browser's languages.
  if (connecting) {
    return (
      <LanguageProvider setting="system">
        <ConnectPage />
      </LanguageProvider>
    )
  }
  if (failure) {
    return (
      <LanguageProvider setting="system">
        {failure instanceof OpenElsewhere ? <Elsewhere /> : <Failure error={failure} />}
      </LanguageProvider>
    )
  }
  if (!device) {
    return (
      <LanguageProvider setting="system">
        <Rebuilding progress={progress} />
      </LanguageProvider>
    )
  }
  return (
    <DeviceContext.Provider value={device}>
      <LanguageFromSettings>
        <Running device={device} />
      </LanguageFromSettings>
    </DeviceContext.Provider>
  )
}

function Running({ device }: { device: WebDevice }) {
  const t = useT()
  const theme = useThemeFromSettings()
  // On a phone, toasts come in at the top, clear of the bottom bars.
  const phone = usePhone()
  useAppearanceFromSettings()
  const [sync] = useState(() =>
    createSyncController(device, async () =>
      Boolean((await device.bus.query('account.get'))?.userId),
    ),
  )
  const [resumed, setResumed] = useState(false)
  // null: no row yet (a device that never signed in); undefined: not read yet.
  const { account, signedIn, known } = useAccount()

  useEffect(() => {
    const onOnline = () => {
      finishUnderway(device)
        .then(async (tried) => {
          if (!tried) return
          await sync.accountChanged()
          void sync.syncNow()
        })
        .catch((error: unknown) => {
          toast.error(isAnotherLibrary(error) ? t('signIn.anotherLibrary') : String(error))
        })
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `t` follows the language
  }, [device, sync])
  useEffect(() => {
    if (import.meta.env.DEV) Object.assign(globalThis, { keiko: device })
  }, [device])
  // A provider's sign-in is picked up first; sync starts after, with the account it recorded.
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    resumeSession(device)
      .then(() => sync.accountChanged())
      .catch((error: unknown) => {
        toast.error(isAnotherLibrary(error) ? t('signIn.anotherLibrary') : String(error))
      })
      .finally(() => {
        if (!live) return
        setResumed(true)
        stop = sync.start()
      })
    return () => {
      live = false
      stop?.()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the app starts
  }, [device, sync])

  // A library made without an account starts on onboarding; an account's never does (signed out,
  // it shows "Sign in to sync").
  const choosing = known && device.library.accountId === null && !signedIn && !account?.offline
  const onboarding = useNeedsOnboarding(sync, resumed, account?.userId ?? null)
  return (
    <SyncContext.Provider value={sync}>
      <ThemeContext.Provider value={theme}>
        <TooltipProvider>
          <LongChangesProvider>
            {!known || (!choosing && onboarding === undefined) ? (
              <Rebuilding progress={null} />
            ) : choosing ? (
              <SignInPage />
            ) : onboarding === 'wait' ? (
              <Rebuilding progress={null} />
            ) : onboarding ? (
              <OnboardingPage />
            ) : (
              <RouterProvider router={router} />
            )}
            {account !== undefined &&
              (choosing || (onboarding !== undefined && onboarding !== 'wait')) && (
                <SplashUntilDrawn />
              )}
            <SyncScreens />
            <UndoToasts />
            <RecoveryKeyDialog />
            <NameStepDialog />
            <ActivityCue />
            <Toaster theme={theme} position={phone ? 'top-center' : 'bottom-right'} />
          </LongChangesProvider>
        </TooltipProvider>
      </ThemeContext.Provider>
    </SyncContext.Provider>
  )
}

function Elsewhere() {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper px-4 text-center">
      <p className="font-serif text-2xl">{t('startup.elsewhere')}</p>
      <p className="max-w-md text-ink-3">{t('startup.elsewhereBody')}</p>
      <Button onClick={takeOver}>{t('startup.useHere')}</Button>
    </div>
  )
}

function Failure({ error }: { error: unknown }) {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-paper">
      <p className="font-serif text-2xl">{t('startup.failed')}</p>
      <p className="text-ink-3">{messageOf(error)}</p>
    </div>
  )
}
