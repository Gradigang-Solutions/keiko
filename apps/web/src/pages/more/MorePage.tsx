import { BarChart3, Settings, Upload } from 'lucide-react'
import { Page } from '@/shared/ui/page/Page'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { Panel } from '@/shared/ui/panel/Panel'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { AppVersion } from '@/shared/ui/page/AppVersion'
import { useT } from '@/shared/hooks/i18n/useT'
import { PendingChangesRow } from './components/PendingChangesRow'
import { BrowseNavRow } from './components/BrowseNavRow'
import { AccountStatus } from '@/features/account'
import { AdminNavRow } from '@/features/admin'

export function MorePage() {
  const t = useT()
  return (
    <Page layout="phone" top="bar" bottom="roomy">
      <PhoneBar title={t('shell.more')} />
      <Panel as="section" clip="hidden">
        <BrowseNavRow />
        <LinkRow icon={<BarChart3 />} label={t('screen.stats')} command={['nav.stats.open']} />
        <LinkRow icon={<Settings />} label={t('screen.settings')} command={['nav.settings.open']} />
        <LinkRow icon={<Upload />} label={t('more.import')} command={['ui.import.open']} />
        <AdminNavRow />
        <PendingChangesRow />
      </Panel>
      <AccountStatus variant="row" />
      <AppVersion named className="self-center" />
    </Page>
  )
}
