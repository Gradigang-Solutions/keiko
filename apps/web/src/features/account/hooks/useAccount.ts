import { useQuery } from '@/shared/hooks/read/useQuery'

export function useAccount() {
  const account = useQuery('account.get', undefined)
  return { account, signedIn: Boolean(account?.userId), known: account !== undefined }
}
