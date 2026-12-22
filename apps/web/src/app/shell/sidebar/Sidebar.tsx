import { cn } from '@keiko/ui-web/lib/utils'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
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
  const nav = useRef<HTMLElement>(null)
  const rail = useFolded(nav, expanded)
  const aiOn = useAiEnabled()
  const [home, ...others] = sidebarScreens.filter((screen) => aiOn || screen.path !== '/ai')

  return (
    <nav
      ref={nav}
      aria-label={t('shell.primaryNav')}
      className={cn(
        'shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-out motion-reduce:transition-none',
        expanded ? 'w-sidebar' : 'w-14',
      )}
    >
      <div
        className={cn(
          'flex h-full flex-col gap-4.5 overflow-x-hidden overflow-y-auto py-3.5',
          rail ? 'w-14 items-center px-2' : 'w-sidebar px-2.5',
        )}
      >
        <SidebarHeader expanded={expanded} rail={rail} />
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
      </div>
    </nav>
  )
}

function useFolded(nav: RefObject<HTMLElement | null>, expanded: boolean) {
  const [wide, setWide] = useState(expanded)
  useLayoutEffect(() => {
    if (expanded) {
      setWide(true)
      return
    }
    let live = true
    const slides = nav.current?.getAnimations() ?? []
    void Promise.allSettled(slides.map((slide) => slide.finished)).then(() => {
      if (live) setWide(false)
    })
    return () => {
      live = false
    }
  }, [nav, expanded])
  return !expanded && !wide
}
