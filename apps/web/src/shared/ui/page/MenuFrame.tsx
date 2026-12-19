import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { Page } from './Page'

const bodies = {
  reading: 'max-w-reading gap-7',
  wide: 'gap-4',
}

export function MenuFrame({
  menu,
  body = 'reading',
  children,
}: {
  menu?: ReactNode
  body?: keyof typeof bodies
  children: ReactNode
}) {
  if (!menu)
    return (
      <Page layout="wide" className="max-w-none">
        <div className="flex flex-col gap-7">{children}</div>
      </Page>
    )
  return (
    <Page layout="wide">
      <div className="flex items-start gap-8">
        <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
        <div className={cn('flex min-w-0 flex-1 flex-col', bodies[body])}>{children}</div>
      </div>
    </Page>
  )
}
