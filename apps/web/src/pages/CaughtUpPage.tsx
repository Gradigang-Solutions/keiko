import { useSearch } from '@tanstack/react-router'
import { CaughtUp } from '@/features/review'

export function CaughtUpPage() {
  const { next }: { next?: number } = useSearch({ strict: false })
  return <CaughtUp nextDueAt={next ?? null} />
}
