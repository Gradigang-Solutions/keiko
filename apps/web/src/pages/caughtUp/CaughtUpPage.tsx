import { useSearch } from '@tanstack/react-router'
import { CaughtUp } from './components/CaughtUp'

export function CaughtUpPage() {
  const { next }: { next?: number } = useSearch({ strict: false })
  return <CaughtUp nextDueAt={next ?? null} />
}
