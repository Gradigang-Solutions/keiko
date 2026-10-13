import { BarChart3, ChevronRight, Command, Search, Settings, Upload } from 'lucide-react'
import type { ReactNode } from 'react'
import { useDevice } from '../deviceContext'
import { useFormat } from '../format'
import { useT } from '../language'
import { useQuery } from '../read'
import { AccountStatus } from '../shell/AccountStatus'

/** One of More's rows: an icon, a label, a count. */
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

/**
 * More (M03), at phone width: the screens the tab bar has no room for, the Anki import, and the
 * account. Keyboard shortcuts stay in Settings on wider screens (a phone has no keyboard).
 */
export function More() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const cards = useQuery('card.count', { query: '' })
  const go =
    (
      id:
        | 'nav.browse.open'
        | 'nav.stats.open'
        | 'nav.settings.open'
        | 'ui.import.open'
        | 'ui.palette.open',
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
        {row(<Command />, t('more.commands'), go('ui.palette.open'))}
      </section>
      <AccountStatus variant="row" />
    </div>
  )
}
