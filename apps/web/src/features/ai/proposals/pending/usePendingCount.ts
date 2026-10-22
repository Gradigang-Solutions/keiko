import { useQuery } from '@/lib/read/useQuery'

export function usePendingCount(): number {
  const pending = useQuery('proposal.list', {})
  return pending?.reduce((sum, proposal) => sum + proposal.items, 0) ?? 0
}
