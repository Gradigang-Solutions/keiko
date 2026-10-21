import type { SettingValue } from '@keiko/commands'
import { useLocation, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { saveView, useView } from '@/lib/views'

const launchedOn = window.location.pathname
// The shell mounts again after Review (a route outside it): going Home then mustn't redirect again.
let started = false

const opening = {
  decks: 'nav.decks.open',
  topics: 'nav.topics.open',
} as const

export function useStartScreen() {
  const { bus } = useDevice()
  const router = useRouter()
  const { pathname, searchStr } = useLocation()
  const last = useView('app.lastScreen')

  useEffect(() => {
    if (started) return
    started = true
    // Only a start on Home's address: a link to a screen (a review) opens that screen.
    if (launchedOn !== '/' || pathname !== '/') return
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
