import type { ReactNode } from 'react'
import { AdminCard } from '../AdminCard'

export function TotalCard({
  icon,
  title,
  description,
  value,
  of,
}: {
  icon: ReactNode
  title: string
  description: string
  value: string
  of?: string
}) {
  return (
    <AdminCard icon={icon} title={title} description={description}>
      <p className="text-figure tabular-nums text-ink-1">
        {value}
        {of && <span className="text-body whitespace-nowrap text-ink-4"> / {of}</span>}
      </p>
    </AdminCard>
  )
}
