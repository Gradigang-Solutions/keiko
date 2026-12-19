import type { AdminOverview } from '@keiko/data'
import { cn } from '@keiko/ui-web/lib/utils'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useT } from '@/shared/hooks/i18n/useT'
import { AdminCard } from '../AdminCard'

const dots = { up: 'bg-green', down: 'bg-amber', off: 'bg-ink-4' } as const

export function ServicesPanel({ services }: { services: AdminOverview['services'] }) {
  const t = useT()
  const rows = [
    { key: 'postgres', title: t('admin.postgres'), state: services.postgres },
    { key: 'garage', title: t('admin.garage'), state: services.files },
  ] as const
  return (
    <AdminCard title={t('admin.services')} description={t('admin.servicesInfo')} body="flush">
      {rows.map((row) => (
        <ItemRow
          key={row.key}
          density="compact"
          icon={
            <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dots[row.state])} />
          }
          title={row.title}
          end={
            <span className="font-mono text-meta text-ink-3">{t(`admin.status.${row.state}`)}</span>
          }
        />
      ))}
    </AdminCard>
  )
}
