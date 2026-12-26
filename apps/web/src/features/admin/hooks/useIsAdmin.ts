import { useView } from '@/shared/hooks/screen/useView'
import { useAccount } from '@/features/account'

export function useIsAdmin() {
  const { account, signedIn } = useAccount()
  const access = useView('admin.access')
  const answered = signedIn && access?.userId === account?.userId
  return { admin: answered && access?.admin === true, known: !signedIn || answered }
}
