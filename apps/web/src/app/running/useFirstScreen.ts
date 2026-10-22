import type { WebDevice } from '@/lib/device/types'
import { useAccount } from '@/lib/account/useAccount'
import type { SyncController } from '@/lib/sync/controller'
import { useNeedsOnboarding } from '@/features/onboarding'

type FirstScreen = 'opening' | 'signIn' | 'onboarding' | 'app'

export function useFirstScreen(
  device: WebDevice,
  sync: SyncController,
  resumed: boolean,
): { screen: FirstScreen; splash: boolean } {
  // null: no row yet (a device that never signed in); undefined: not read yet.
  const { account, signedIn, known } = useAccount()
  // A library made without an account starts on onboarding; an account's never does (signed out,
  // it shows "Sign in to sync").
  const choosing = known && device.library.accountId === null && !signedIn && !account?.offline
  const onboarding = useNeedsOnboarding(sync, resumed, account?.userId ?? null)
  const screen: FirstScreen =
    !known || (!choosing && onboarding === undefined)
      ? 'opening'
      : choosing
        ? 'signIn'
        : onboarding === 'wait'
          ? 'opening'
          : onboarding
            ? 'onboarding'
            : 'app'
  const splash =
    account !== undefined && (choosing || (onboarding !== undefined && onboarding !== 'wait'))
  return { screen, splash }
}
