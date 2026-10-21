import { BarChart3, ChevronRight, Inbox, Search, Settings, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery, useSettingValue } from '@/lib/read'
import { usePendingCount } from '@/features/ai'
import { AccountStatus } from './AccountStatus'

const row = (icon: ReactNode, label: string, run: () => void, end?: ReactNode) => (
  <button
    type="button"
    className="flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-start text-[15px] last:border-b-0 [&>svg]:size-5 [&>svg]:text-ink-3"
    onClick={run}
  >
    {icon}
    <span className="flex-1">{label}</span>
    {end && <span className="font-mono text-[13px] text-ink-4">{end}</span>}
    <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
  </button>
)

export function More() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const cards = useQuery('card.count', { query: '' })
  const pending = usePendingCount()
  const aiOn = useSettingValue('ai.enabled') === true
  const go =
    (
      id:
        | 'nav.browse.open'
        | 'nav.stats.open'
        | 'nav.settings.open'
        | 'ui.import.open'
        | 'ui.pendingChanges.open',
    ) =>
    () =>
      void bus.execute(id).catch(console.error)
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-8">
      <h1 className="font-serif text-[32px] leading-tight">{t('shell.more')}</h1>
      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        {row(
          <Search />,
          t('more.browse'),
          go('nav.browse.open'),
          cards === undefined ? undefined : format.number(cards),
        )}
        {row(<BarChart3 />, t('screen.stats'), go('nav.stats.open'))}
        {row(<Settings />, t('screen.settings'), go('nav.settings.open'))}
        {row(<Upload />, t('more.import'), go('ui.import.open'))}
        {!aiOn &&
          pending > 0 &&
          row(<Inbox />, t('ask.pending'), go('ui.pendingChanges.open'), format.number(pending))}
      </section>
      <AccountStatus variant="row" />
    </div>
  )
}
