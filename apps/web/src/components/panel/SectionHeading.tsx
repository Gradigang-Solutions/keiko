import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { usePhone } from '@/lib/phone'

const headings = {
  title: 'text-lead font-semibold tracking-heading',
  label: 'text-caption font-medium tracking-caps text-ink-4 uppercase',
  small: 'text-ui font-semibold text-ink-1',
}

export type SectionHeadingLook = keyof typeof headings

/** A section's heading line. `title` turns into the phone's small caps label by itself. */
export function SectionHeading({
  title,
  caption,
  count,
  note,
  heading,
  tone,
  end,
}: {
  title: string
  caption?: ReactNode
  count?: ReactNode
  note?: ReactNode
  heading: SectionHeadingLook
  tone?: 'danger' | undefined
  end?: ReactNode
}) {
  const phone = usePhone()
  const look = heading === 'title' && phone ? 'label' : heading
  const Tag = heading === 'small' ? 'h3' : 'h2'
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-2">
        <Tag className={cn(headings[look], tone === 'danger' && look !== 'label' && 'text-red')}>
          {title}
        </Tag>
        {count !== undefined && <span className="text-ui text-ink-4">{count}</span>}
        {note}
        {end && <div className="ms-auto">{end}</div>}
      </div>
      {caption && <p className="text-ui text-ink-4">{caption}</p>}
    </div>
  )
}
