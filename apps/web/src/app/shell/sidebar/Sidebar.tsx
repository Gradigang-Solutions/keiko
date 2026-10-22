import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { ReviewNavItem } from '@/features/review'
import { AccountStatus } from '@/features/account'
import { NavGroup } from '@/components/nav/NavGroup'
import { PinnedTopicsNav } from '@/features/topics'
import { PendingNavItem } from '@/features/ai'
import { useUiAction } from '@/lib/device/uiActions'
import { saveView, useView } from '@/lib/screen/views'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'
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

  // On the rail the pinned label and the account keep their heights: no row moves on collapse.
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
        <ScreenLink screen={settingsScreen} rail={rail} />
        <AccountStatus variant={rail ? 'rail' : 'sidebar'} />
      </NavGroup>
    </nav>
  )
}
