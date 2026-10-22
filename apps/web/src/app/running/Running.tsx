import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import type { WebDevice } from '@/lib/device/types'
import { SyncContext } from '@/lib/sync/context'
import { useAppearanceFromSettings } from '@/theme/appearance'
import { ThemeContext, useThemeFromSettings } from '@/theme/theme'
import { LongChangesProvider } from '@/components/dialogs/longChange/LongChangesProvider'
import { SyncScreens } from '@/features/sync'
import { OnboardingPage } from '@/pages/OnboardingPage'
import { SignInPage } from '@/pages/SignInPage'
import { Notices } from '../notices/Notices'
import { router } from '../startup/boot'
import { Rebuilding } from '../startup/Rebuilding'
import { SplashUntilDrawn } from '../startup/SplashUntilDrawn'
import { useAccountSync } from './useAccountSync'
import { useFirstScreen } from './useFirstScreen'

export function Running({ device }: { device: WebDevice }) {
  const theme = useThemeFromSettings()
  useAppearanceFromSettings()
  const { sync, resumed } = useAccountSync(device)
  const { screen, splash } = useFirstScreen(device, sync, resumed)
  return (
    <SyncContext.Provider value={sync}>
      <ThemeContext.Provider value={theme}>
        <TooltipProvider>
          <LongChangesProvider>
            {screen === 'opening' ? (
              <Rebuilding progress={null} />
            ) : screen === 'signIn' ? (
              <SignInPage />
            ) : screen === 'onboarding' ? (
              <OnboardingPage />
            ) : (
              <RouterProvider router={router} />
            )}
            {splash && <SplashUntilDrawn />}
            <SyncScreens />
            <Notices />
          </LongChangesProvider>
        </TooltipProvider>
      </ThemeContext.Provider>
    </SyncContext.Provider>
  )
}
