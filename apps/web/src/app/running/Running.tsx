import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { useEffect } from 'react'
import { RouterProvider, useRouterState } from '@tanstack/react-router'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import { useBack } from '@/shared/hooks/screen/useBack'
import { useRun } from '@/shared/hooks/device/useRun'
import { SyncContext } from '@/shared/hooks/sync/useSync'
import { useAppearanceFromSettings } from '@/theme/appearance'
import { ThemeContext, useThemeFromSettings } from '@/theme/theme'
import { LongChangesProvider } from './LongChangesProvider'
import { useKeepPhoneReminders, useKeepReminders, useReminderTaps } from '@/features/reminders'
import { SyncScreens } from '@/features/sync'
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage'
import { SignInPage } from '@/pages/signIn/SignInPage'
import { Notices } from '../notices/Notices'
import { renewScreens } from '../router/renewScreens'
import { listenForBack } from '../startup/backButton'
import { router } from '../startup/boot'
import { FirstDownload } from '../startup/FirstDownload'
import { Rebuilding } from '../startup/Rebuilding'
import { SplashUntilDrawn } from '../startup/SplashUntilDrawn'
import { useAccountSync } from './useAccountSync'
import { useFirstScreen } from './useFirstScreen'
import { useKeepRegistered } from './useKeepRegistered'

export function Running({ device }: { device: WebDevice }) {
  const theme = useThemeFromSettings()
  useAppearanceFromSettings()
  const { sync, resumed } = useAccountSync(device)
  const { screen, splash } = useFirstScreen(device, sync, resumed)
  useKeepReminders(device, sync)
  useKeepRegistered(device, sync)
  const reviewing = useReviewing()
  useKeepPhoneReminders(device, reviewing)
  useReminderTaps(device, sync, reminderAddress)
  useBackButton(screen === 'app')
  return (
    <SyncContext.Provider value={sync}>
      <ThemeContext.Provider value={theme}>
        <TooltipProvider>
          <LongChangesProvider>
            {screen === 'opening' ? (
              <Rebuilding progress={null} />
            ) : screen === 'downloading' ? (
              <FirstDownload sync={sync} />
            ) : screen === 'signIn' ? (
              <SignInPage />
            ) : screen === 'onboarding' ? (
              <OnboardingPage />
            ) : (
              <RouterProvider router={router} />
            )}
            {splash && <SplashUntilDrawn />}
            <SyncScreens
              covered={screen === 'opening' || screen === 'downloading'}
              reviewing={screen === 'app' && reviewing}
            />
            <Notices />
          </LongChangesProvider>
        </TooltipProvider>
      </ThemeContext.Provider>
    </SyncContext.Provider>
  )
}

const REVIEW = /^\/review\/(?!caught-up)([^/]+)/

const useReviewing = () =>
  useRouterState({ router, select: ({ location }) => REVIEW.test(location.pathname) })

const reminderAddress = {
  review: () => {
    const id = REVIEW.exec(router.state.location.pathname)?.[1]
    return id ? decodeURIComponent(id) : null
  },
  show: (library: string) => void router.navigate({ to: '/', search: { library } as never }),
  renew: renewScreens,
  clear: () => router.navigate({ to: '/', search: {}, replace: true }),
}

function useBackButton(routed: boolean) {
  const run = useRun()
  useBack(!routed, () => void shell()?.leave().catch(console.error))
  useEffect(() => listenForBack(router, () => run('nav.home.open')), [run])
}
