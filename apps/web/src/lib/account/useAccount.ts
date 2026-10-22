import { useQuery } from '@/lib/read/useQuery'

/** `known` once the account is read; `signedIn` when it's an account's, not an offline one. */
export function useAccount() {
  const account = useQuery('account.get', undefined)
  return { account, signedIn: Boolean(account?.userId), known: account !== undefined }
}
