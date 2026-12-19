import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { Panel } from '@/shared/ui/panel/Panel'

const bodies = {
  padded: 'flex flex-col gap-3 px-5 py-4',
  flush: 'flex flex-col py-1',
}

export function AdminCard({
  icon,
  title,
  description,
  end,
  body = 'padded',
  children,
}: {
  icon?: ReactNode
  title: string
  description: string
  end?: ReactNode
  body?: keyof typeof bodies
  children: ReactNode
}) {
  return (
    <Panel as="section">
      <header className="flex items-start gap-2 border-b border-line-soft px-5 py-3.5 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-ink-3">
        {icon}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-ui font-medium text-ink-1">{title}</h2>
          <p className="text-meta text-ink-4">{description}</p>
        </div>
        {end}
      </header>
      <div className={cn(bodies[body])}>{children}</div>
    </Panel>
  )
}
