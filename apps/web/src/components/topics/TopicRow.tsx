import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { MasteryBar } from './MasteryBar'
import { TopicDot } from './TopicDot'

/** A row of a phone topic list (`ul` in a panel); `dot` is the path whose colour it shows. */
export function TopicRow({
  name,
  detail,
  dot,
  mastery,
  onOpen,
  chevron = true,
  className,
}: {
  name: string
  detail?: ReactNode
  dot?: string
  mastery: number
  onOpen: () => void
  chevron?: boolean
  className?: string
}) {
  return (
    <li className={cn('border-b border-line-soft last:border-0', className)}>
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-3 text-start"
        onClick={onOpen}
      >
        {dot && <TopicDot path={dot} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className="truncate font-mono text-body">
            {name}
          </span>
          {detail && <span className="text-ui text-ink-4">{detail}</span>}
        </span>
        <MasteryBar mastery={mastery} className="w-[96px]" />
        {chevron && <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />}
      </button>
    </li>
  )
}
