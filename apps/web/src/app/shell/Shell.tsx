import type { SettingValue } from '@keiko/commands'
import { shell } from '@/shared/lib/native/shell'
import { cn } from '@keiko/ui-web/lib/utils'
import { Outlet, useLocation, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { FullScreen } from '@/shared/ui/page/FullScreen'
import { PhoneBarProvider } from './PhoneBarProvider'
import { Palette } from '@/features/palette'
import { ReminderLauncher } from '@/features/reminders'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { usePhone } from '@/shared/hooks/usePhone'
import { useKeyboard } from './useKeyboard'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { PhoneTopBar } from './PhoneTopBar'
import { Sidebar } from './sidebar/Sidebar'
import { TabBar } from './TabBar'

// One tree at every width, so turning a phone keeps the screen and what's on it.
export function Shell() {
  usePersistentStorage()
  useKeyboard()
  useStartScreen()
  const phone = usePhone()
  // On wide screens the page doesn't bounce at its ends: a pane kept in place (a topic's tree)
  // would bounce with it while the sidebar stays still. A phone keeps its native bounce.
  const wide = 'min-w-0 overscroll-y-none'
  return (
    <PhoneBarProvider>
      <FullScreen row={!phone}>
        {!phone && <Sidebar />}
        {phone && <PhoneTopBar />}
        <main className={cn('flex flex-1 flex-col overflow-y-auto', phone ? 'min-h-0' : wide)}>
          <Outlet />
        </main>
        {phone && <TabBar />}
        <Palette />
        <ReminderLauncher />
      </FullScreen>
    </PhoneBarProvider>
  )
}

// Best effort: Chrome and Safari decide on their own, Firefox asks the user once; without it Safari
// clears storage after 7 days without a visit.
function usePersistentStorage() {
  useEffect(() => {
    const storage = navigator.storage as StorageManager | undefined
    if (!storage?.persist) return
    storage
      .persisted()
      .then((persisted) => persisted || storage.persist())
      .catch(() => {})
  }, [])
}

const launchedOn = window.location.pathname
// The shell mounts again after Review (a route outside it): going Home then mustn't redirect again.
let started = false

const opening = {
  decks: 'nav.decks.open',
  topics: 'nav.topics.open',
} as const

const tappedReminder = (search: string) =>
  search.includes('reminder=') || (shell() !== null && search.includes('library='))

function useStartScreen() {
  const { bus } = useDevice()
  const router = useRouter()
  const { pathname, searchStr } = useLocation()
  const last = useView('app.lastScreen')

  useEffect(() => {
    if (started) return
    started = true
    // A tapped reminder opens its review instead.
    if (launchedOn !== '/' || pathname !== '/' || tappedReminder(searchStr)) return
    void bus.query('settings.get', { section: 'general' }).then((general) => {
      const choice = general['general.startScreen'] as SettingValue<'general.startScreen'>
      if (choice === 'lastScreen') {
        if (last !== '/') void router.navigate({ href: last, replace: true })
      } else if (choice !== 'home') {
        void bus.execute(opening[choice]).catch(console.error)
      }
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, when the app starts (`started`)
  }, [])

  useEffect(() => {
    if (started) saveView('app.lastScreen', `${pathname}${searchStr}`)
  }, [pathname, searchStr])
}
