import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { useAccount } from '@/features/account'

export function useIsAdmin() {
  const { account, signedIn } = useAccount()
  const userId = account?.userId ?? null
  const { data, failed } = useServiceQuery('admin.access.get', signedIn ? undefined : null, [
    userId,
  ])
  return {
    admin: signedIn && data === true,
    known: !signedIn || data !== undefined || failed,
  }
}
