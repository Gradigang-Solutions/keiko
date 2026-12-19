import { CloudOff, MonitorSmartphone, RefreshCw, Users } from 'lucide-react'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { PanelColumn } from '@/shared/ui/panel/PanelColumn'
import { Pending } from '@/shared/ui/panel/Pending'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { DiskPanel } from './DiskPanel'
import { NewAccountsPanel } from './NewAccountsPanel'
import { ServicesPanel } from './ServicesPanel'
import { TopAccountsPanel } from './TopAccountsPanel'
import { TotalCard } from './TotalCard'

export function Overview() {
  const t = useT()
  const format = useFormat()
  const { data: overview, failed, reload } = useServiceQuery('admin.overview.get', undefined)
  if (failed) return <EmptyNote>{t('admin.unreachable')}</EmptyNote>
  if (!overview) return <Pending height={320} />
  const { disk, storage } = overview
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <TotalCard
          icon={<Users />}
          title={t('admin.accounts')}
          description={t('admin.accountsInfo')}
          value={format.number(overview.accounts)}
        />
        <TotalCard
          icon={<RefreshCw />}
          title={t('admin.syncedToday')}
          description={t('admin.syncedTodayInfo')}
          value={format.number(overview.syncedToday)}
        />
        <TotalCard
          icon={<CloudOff />}
          title={t('admin.overLimit')}
          description={t('admin.overLimitInfo')}
          value={format.number(overview.overLimit)}
        />
        <TotalCard
          icon={<MonitorSmartphone />}
          title={t('admin.devices')}
          description={t('admin.devicesInfo')}
          value={format.number(overview.devices)}
        />
      </div>
      <DiskPanel storage={storage} disk={disk} services={overview.services} onChange={reload} />
      <div className="flex flex-wrap items-start gap-4">
        <PanelColumn grow={2} basis={420}>
          <TopAccountsPanel top={overview.top} stored={storage.libraries + (storage.files ?? 0)} />
        </PanelColumn>
        <PanelColumn basis={320} gap={4}>
          <NewAccountsPanel weeks={overview.newAccounts} />
          <ServicesPanel services={overview.services} />
        </PanelColumn>
      </div>
    </>
  )
}
