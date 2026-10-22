import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const widths = {
  content: 'mx-auto max-w-content',
  reading: 'mx-auto max-w-reading',
  workspace: 'flex-1',
}

const looks = {
  responsive: {
    side: 'px-4 sm:px-7',
    gap: { normal: 'gap-5 sm:gap-7', tight: 'gap-4' },
    top: { normal: 'pt-5 sm:pt-8', bar: 'pt-1 sm:pt-8', tight: 'pt-3 sm:pt-6' },
    bottom: { normal: 'pb-4 sm:pb-7', roomy: 'pb-8 sm:pb-10', none: '' },
  },
  wide: {
    side: 'px-7',
    gap: { normal: 'gap-7', tight: 'gap-4' },
    top: { normal: 'pt-8', bar: 'pt-8', tight: 'pt-6' },
    bottom: { normal: 'pb-7', roomy: 'pb-10', none: '' },
  },
  phone: {
    side: 'px-4',
    gap: { normal: 'gap-5', tight: 'gap-4' },
    top: { normal: 'pt-5', bar: 'pt-1', tight: 'pt-3' },
    bottom: { normal: 'pb-4', roomy: 'pb-8', none: '' },
  },
}

/** A screen's column. `top="bar"` sits under the phone's top bar. */
export function Page({
  width = 'content',
  layout = 'responsive',
  gap = 'normal',
  top = 'normal',
  bottom = 'normal',
  className,
  children,
}: {
  width?: keyof typeof widths
  layout?: keyof typeof looks
  gap?: 'normal' | 'tight'
  top?: 'normal' | 'bar' | 'tight'
  bottom?: 'normal' | 'roomy' | 'none'
  className?: string
  children: ReactNode
}) {
  const look = looks[layout]
  return (
    <div
      className={cn(
        'flex w-full min-w-0 flex-col',
        widths[width],
        look.side,
        look.gap[gap],
        look.top[top],
        look.bottom[bottom],
        className,
      )}
    >
      {children}
    </div>
  )
}
