import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import type { WebDevice } from '@/shared/lib/device/types'
import { SyncContext } from '@/shared/lib/sync/context'
import { useAppearanceFromSettings } from '@/theme/appearance'
import { ThemeContext, useThemeFromSettings } from '@/theme/theme'
import { LongChangesProvider } from '@/shared/ui/dialogs/LongChangesProvider'
import { SyncScreens } from '@/features/sync'
import { OnboardingPage } from '@/pages/onboarding/OnboardingPage'
import { SignInPage } from '@/pages/signIn/SignInPage'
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
