import type { AdminOverview } from '@keiko/data'
import { Pill } from '@/shared/ui/controls/Pill'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { AdminCard } from '../AdminCard'

const tones = { up: 'ok', down: 'warn', off: 'neutral' } as const

export function ServicesPanel({
  services,
  version,
}: {
  services: AdminOverview['services']
  version: string | null
}) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  return (
    <AdminCard title={t('admin.services')} description={t('admin.servicesInfo')}>
      <div className="-mx-5 -mb-4.5">
        <ItemRow
          density="compact"
          title={t('admin.fileStore')}
          end={
            <Pill tone={tones[services.files]} caps>
              {t(`admin.status.${services.files}`)}
            </Pill>
          }
        />
        <ItemRow
          density="compact"
          title={t('admin.lastCollect')}
          end={
            <span className="text-meta text-ink-3">
              {services.lastCollect === null
                ? t('admin.never')
                : format.ago(services.lastCollect, minute * 60_000)}
            </span>
          }
        />
        <ItemRow
          density="compact"
          title={t('admin.version')}
          end={<span className="font-mono text-meta text-ink-3">{version ?? '–'}</span>}
        />
      </div>
    </AdminCard>
  )
}
