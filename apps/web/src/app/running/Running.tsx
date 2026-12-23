import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { useEffect } from 'react'
import { RouterProvider } from '@tanstack/react-router'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import { useBack } from '@/shared/hooks/screen/useBack'
import { useRun } from '@/shared/hooks/device/useRun'
import { SyncContext } from '@/shared/hooks/sync/useSync'
import { useAppearanceFromSettings } from '@/theme/appearance'
import { ThemeContext, useThemeFromSettings } from '@/theme/theme'
import { LongChangesProvider } from './LongChangesProvider'
import { useKeepReminders } from '@/features/reminders'
import { SyncScreens } from '@/features/sync'
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage'
import { SignInPage } from '@/pages/signIn/SignInPage'
import { Notices } from '../notices/Notices'
import { listenForBack } from '../startup/backButton'
import { router } from '../startup/boot'
import { FirstDownload } from '../startup/FirstDownload'
import { Rebuilding } from '../startup/Rebuilding'
import { SplashUntilDrawn } from '../startup/SplashUntilDrawn'
import { useAccountSync } from './useAccountSync'
import { useFirstScreen } from './useFirstScreen'

export function Running({ device }: { device: WebDevice }) {
  const theme = useThemeFromSettings()
  useAppearanceFromSettings()
  const { sync, resumed } = useAccountSync(device)
  const { screen, splash } = useFirstScreen(device, sync, resumed)
  useKeepReminders(device, sync)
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
            <SyncScreens covered={screen === 'opening' || screen === 'downloading'} />
            <Notices />
          </LongChangesProvider>
        </TooltipProvider>
      </ThemeContext.Provider>
    </SyncContext.Provider>
  )
}

function useBackButton(routed: boolean) {
  const run = useRun()
  useBack(!routed, () => void shell()?.leave().catch(console.error))
  useEffect(() => listenForBack(router, () => run('nav.home.open')), [run])
}
