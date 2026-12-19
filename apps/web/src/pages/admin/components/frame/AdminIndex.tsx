import { adminTabs } from '@keiko/commands'
import { Page } from '@/shared/ui/page/Page'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { Panel } from '@/shared/ui/panel/Panel'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { sectionTitles } from '../../lib/sections'

export function AdminIndex() {
  const t = useT()
  const run = useRun()
  return (
    <Page layout="phone" top="bar">
      <PhoneBar
        fullscreen
        title={t('screen.admin')}
        back={{ label: t('shell.more'), onBack: () => run('nav.more.open') }}
      />
      <Panel clip="hidden">
        {adminTabs.map((tab) => (
          <LinkRow key={tab} label={t(sectionTitles[tab])} command={['nav.admin.open', { tab }]} />
        ))}
      </Panel>
    </Page>
  )
}
