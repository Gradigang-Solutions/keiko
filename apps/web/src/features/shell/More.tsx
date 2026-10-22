import { BarChart3, Inbox, Search, Settings, Upload } from 'lucide-react'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { LinkRow } from '@/components/rows/LinkRow'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { usePendingCount } from '@/features/ai'
import { AccountStatus } from './AccountStatus'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'

export function More() {
  const t = useT()
  const format = useFormat()
  const cards = useQuery('card.count', { query: '' })
  const pending = usePendingCount()
  const aiOn = useAiEnabled()
  return (
    <Page layout="phone" top="bar" bottom="roomy">
      <PageHeader title={t('shell.more')} />
      <Panel as="section" clip="hidden">
        <LinkRow
          icon={<Search />}
          label={t('more.browse')}
          command={['nav.browse.open']}
          valueTone="count"
          {...(cards === undefined ? {} : { value: format.number(cards) })}
        />
        <LinkRow icon={<BarChart3 />} label={t('screen.stats')} command={['nav.stats.open']} />
        <LinkRow icon={<Settings />} label={t('screen.settings')} command={['nav.settings.open']} />
        <LinkRow icon={<Upload />} label={t('more.import')} command={['ui.import.open']} />
        {!aiOn && pending > 0 && (
          <LinkRow
            icon={<Inbox />}
            label={t('ask.pending')}
            command={['ui.pendingChanges.open']}
            value={format.number(pending)}
            valueTone="count"
          />
        )}
      </Panel>
      <AccountStatus variant="row" />
    </Page>
  )
}
