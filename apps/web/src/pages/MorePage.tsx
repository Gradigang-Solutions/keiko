import { BarChart3, Settings, Upload } from 'lucide-react'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { LinkRow } from '@/components/rows/LinkRow'
import { useT } from '@/lib/i18n/useT'
import { PendingChangesRow } from '@/features/ai'
import { BrowseNavRow } from '@/features/cards'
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
