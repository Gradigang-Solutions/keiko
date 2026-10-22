import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { SectionHeading, type SectionHeadingLook } from './SectionHeading'

const gaps = { tight: 'gap-2', normal: 'gap-3', roomy: 'gap-4' }

/** A titled block: its heading line, then its content. */
export function Section({
  title,
  caption,
  count,
  note,
  end,
  heading = 'title',
  tone,
  gap = heading === 'title' ? 'normal' : 'tight',
  className,
  children,
}: {
  title: string
  caption?: ReactNode
  count?: ReactNode
  note?: ReactNode
  end?: ReactNode
  heading?: SectionHeadingLook
  tone?: 'danger'
  gap?: keyof typeof gaps
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn('flex flex-col', gaps[gap], className)}>
      <SectionHeading
        title={title}
        caption={caption}
        count={count}
        note={note}
        heading={heading}
        tone={tone}
        end={end}
      />
      {children}
    </section>
  )
}
