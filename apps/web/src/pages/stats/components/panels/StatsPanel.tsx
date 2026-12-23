import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { usePhone } from '@/shared/hooks/usePhone'
import { Panel } from '@/shared/ui/panel/Panel'
import { useStatsCard } from '../../hooks/useStatsCard'
import { useStatsEditor } from '../../hooks/useStatsEditor'

const PADDING = 38

export function StatsPanel({
  title,
  detail,
  fit = false,
  children,
}: {
  title: string
  detail?: ReactNode
  fit?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const { card, caption, pixels, onContent } = useStatsCard()
  const { editing } = useStatsEditor()
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = content.current
    if (!fit || !element) return
    const report = () => onContent(element.offsetHeight + PADDING)
    const observer = new ResizeObserver(report)
    report()
    observer.observe(element)
    return () => observer.disconnect()
  }, [fit, onContent])
  return (
    <Panel as="section" pad="normal" className={phone ? '@container' : '@container h-full'}>
      <div
        ref={content}
        className={fit ? 'flex shrink-0 flex-col gap-4' : 'flex min-h-0 flex-1 flex-col gap-4'}
        style={fit ? { maxHeight: pixels - PADDING } : {}}
      >
        <div className="flex flex-col gap-0.5">
          <div className="flex items-baseline gap-2">
            <h2 dir="auto" className="min-w-0 truncate text-lead font-semibold">
              {card.title ?? title}
            </h2>
            {detail && !editing && (
              <span className="ms-auto shrink-0 text-meta text-ink-4 @max-sm:hidden">{detail}</span>
            )}
          </div>
          {caption && (
            <span dir="auto" className="truncate text-meta text-ink-4">
              {caption}
            </span>
          )}
        </div>
        {children}
      </div>
    </Panel>
  )
}
