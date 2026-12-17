import { cn } from '@keiko/ui-web/lib/utils'
import { useLocation } from '@tanstack/react-router'
import { CountBadge } from '@/shared/ui/nav/CountBadge'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePendingCount } from '@/features/ai'
import { useDueToday } from '@/features/review'
import { useRun } from '@/shared/hooks/device/useRun'
import { useAiEnabled } from '@/shared/hooks/useAiEnabled'
import { usePhoneBar } from '@/shared/hooks/screen/usePhoneBar'
import { isCurrentTab, tabScreens } from './screens'

export function TabBar() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { pathname } = useLocation()
  const due = useDueToday()
  const pendingChanges = usePendingCount()
  const aiOn = useAiEnabled()
  const badges: Partial<Record<string, number>> = { '/': due, '/ai': pendingChanges }
  const tabs = tabScreens.filter((tab) => aiOn || tab.path !== '/ai')
  if (usePhoneBar().fullscreen) return <div aria-hidden className="shrink-0 pb-safe-bar" />
  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className="flex shrink-0 justify-around border-t border-line bg-surface pt-1.5 pb-safe-bar"
    >
      {tabs.map(({ command, label, icon: Icon, path }) => {
        const current = isCurrentTab(pathname, path)
        const badge = badges[path]
        return (
          <a
            key={path}
            href={path}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'relative flex min-w-16 flex-col items-center gap-0.5 px-2 text-micro [&_svg]:size-[22px]',
              current ? 'text-brand-text' : 'text-ink-4',
            )}
            onClick={(event) => {
              event.preventDefault()
              run(command)
            }}
          >
            <Icon />
            {t(label)}
            {badge ? <CountBadge count={format.number(badge)} place="tab" /> : null}
          </a>
        )
      })}
    </nav>
  )
}
