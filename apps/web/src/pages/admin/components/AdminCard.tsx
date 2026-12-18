import type { ReactNode } from 'react'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'

export function AdminCard({
  title,
  description,
  detail,
  children,
}: {
  title: string
  description: string
  detail?: ReactNode
  children: ReactNode
}) {
  return (
    <Panel as="section" pad="normal">
      <div className="flex flex-col gap-0.5">
        <PanelTitle title={title} size="body" {...(detail ? { detail } : {})} />
        <p className="text-meta text-ink-4">{description}</p>
      </div>
      {children}
    </Panel>
  )
}
