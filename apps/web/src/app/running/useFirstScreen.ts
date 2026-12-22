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
  const screen: FirstScreen =
    !known || (!choosing && onboarding === undefined)
      ? 'opening'
      : choosing
        ? 'signIn'
        : onboarding === 'wait'
          ? 'downloading'
          : onboarding
            ? 'onboarding'
            : 'app'
  const splash =
    account !== undefined && (choosing || (onboarding !== undefined && onboarding !== 'wait'))
  return { screen, splash }
}
