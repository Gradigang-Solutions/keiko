import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { Pending } from '@/shared/ui/panel/Pending'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { NewAccountsPanel } from './NewAccountsPanel'
import { ServicesPanel } from './ServicesPanel'
import { StoragePanel } from './StoragePanel'
import { TopAccountsPanel } from './TopAccountsPanel'

export function Overview() {
  const t = useT()
  const format = useFormat()
  const { data: overview, failed } = useServiceQuery('admin.overview.get', undefined)
  if (failed) return <EmptyNote>{t('admin.unreachable')}</EmptyNote>
  if (!overview) return <Pending height={320} />
  const { storage } = overview
  const stored = storage.libraries + (storage.files ?? 0)
  return (
    <>
      <MetricStrip>
        <Metric label={t('admin.accounts')} value={format.number(overview.accounts)} />
        <Metric label={t('admin.syncedToday')} value={format.number(overview.syncedToday)} />
        <Metric label={t('admin.devices')} value={format.number(overview.devices)} />
        <Metric label={t('admin.stored')} value={format.bytes(stored)} />
      </MetricStrip>
      <PanelGrid cols={2} at="lg">
        <StoragePanel storage={storage} disk={overview.disk} />
        <NewAccountsPanel weeks={overview.newAccounts} />
        <TopAccountsPanel top={overview.top} />
        <ServicesPanel services={overview.services} version={overview.version} />
      </PanelGrid>
    </>
  )
}
