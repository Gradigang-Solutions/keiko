import type { WebDevice } from '@/shared/lib/device'
import { useAccount } from '@/features/account'
import type { SyncController } from '@/shared/lib/sync/controller'
import { useNeedsOnboarding } from '@/features/onboarding'

type FirstScreen = 'opening' | 'downloading' | 'signIn' | 'onboarding' | 'app'

export function useFirstScreen(
  device: WebDevice,
  sync: SyncController,
  resumed: boolean,
): { screen: FirstScreen; splash: boolean } {
  // null: no row yet (a device that never signed in); undefined: not read yet.
  const { account, signedIn, known } = useAccount()
  const choosing = known && device.library.accountId === null && !signedIn && !account?.offline
  const onboarding = useNeedsOnboarding(sync, resumed, account?.userId ?? null)
  const screen = !known ? 'opening' : choosing ? 'signIn' : screenAfterSignIn(onboarding)
  const splash =
    account !== undefined && (choosing || (onboarding !== undefined && onboarding !== 'wait'))
  return { screen, splash }
}

function screenAfterSignIn(onboarding: ReturnType<typeof useNeedsOnboarding>): FirstScreen {
  if (onboarding === undefined) return 'opening'
  if (onboarding === 'wait') return 'downloading'
  return onboarding ? 'onboarding' : 'app'
}
