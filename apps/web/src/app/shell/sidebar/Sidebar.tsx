import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/shared/hooks/i18n/useT'
import { ReviewNavItem } from '@/features/review'
import { AccountStatus } from '@/features/account'
import { NavGroup } from '@/shared/ui/nav/NavGroup'
import { PinnedTopicsNav } from '@/features/topics'
import { PendingNavItem } from '@/features/ai'
import { AdminNavItem } from '@/features/admin'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { useAiEnabled } from '@/shared/hooks/useAiEnabled'
import { settingsScreen, sidebarScreens } from '../screens'
import { ScreenLink } from './ScreenLink'
import { SidebarHeader } from './SidebarHeader'

export function Sidebar() {
  const t = useT()
  const expanded = useView('sidebar.expanded')
  useUiAction('sidebar.set', ({ expanded: wanted }) =>
    saveView('sidebar.expanded', wanted ?? !expanded),
  )
  const rail = !expanded
  const aiOn = useAiEnabled()
  const [home, ...others] = sidebarScreens.filter((screen) => aiOn || screen.path !== '/ai')

  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className={cn(
        'flex shrink-0 flex-col gap-4.5 overflow-x-hidden overflow-y-auto bg-sidebar py-3.5',
        expanded ? 'w-sidebar px-2.5' : 'w-14 items-center px-2',
      )}
    >
      <SidebarHeader expanded={expanded} />
      <NavGroup rail={rail}>
        {home && <ScreenLink screen={home} rail={rail} />}
        <ReviewNavItem rail={rail} />
        {others.map((screen) => (
          <ScreenLink key={screen.path} screen={screen} rail={rail} />
        ))}
      </NavGroup>
      <PinnedTopicsNav rail={rail} />
      <NavGroup rail={rail} end>
        <PendingNavItem rail={rail} />
        <AdminNavItem rail={rail} />
        <ScreenLink screen={settingsScreen} rail={rail} />
        <AccountStatus variant={rail ? 'rail' : 'sidebar'} />
      </NavGroup>
    </nav>
  )
}
