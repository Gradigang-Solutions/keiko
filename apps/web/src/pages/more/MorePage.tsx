import { BarChart3, Settings, Upload } from 'lucide-react'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { Panel } from '@/shared/ui/panel/Panel'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { useT } from '@/shared/hooks/i18n/useT'
import { PendingChangesRow } from './components/PendingChangesRow'
import { BrowseNavRow } from './components/BrowseNavRow'
import { AccountStatus } from '@/features/account'

export function MorePage() {
  const t = useT()
  return (
    <Page layout="phone" top="bar" bottom="roomy">
      <PageHeader title={t('shell.more')} />
      <Panel as="section" clip="hidden">
        <BrowseNavRow />
        <LinkRow icon={<BarChart3 />} label={t('screen.stats')} command={['nav.stats.open']} />
        <LinkRow icon={<Settings />} label={t('screen.settings')} command={['nav.settings.open']} />
        <LinkRow icon={<Upload />} label={t('more.import')} command={['ui.import.open']} />
        <PendingChangesRow />
      </Panel>
      <AccountStatus variant="row" />
    </Page>
  )
}
