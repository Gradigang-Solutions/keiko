import type { SettingValue } from '@keiko/commands'
import { useLocation, useRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useDevice } from './deviceContext'
import { saveView, useView } from './views'

/** Screens "Open on" can name, by their command. */
const opening = {
  decks: 'nav.decks.open',
  topics: 'nav.topics.open',
} as const

/**
 * "Open on" (Settings → General): when the app starts on Home's address, it shows the screen
 * the setting names instead, or the last one shown. Each screen shown is remembered for that.
 */
export function useStartScreen() {
  const { bus } = useDevice()
  const router = useRouter()
  const { pathname, searchStr } = useLocation()
  const last = useView('app.lastScreen')
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    // Only a start on Home's address: a link to a screen opens that screen.
    if (pathname !== '/') return
    void bus.query('settings.get', { section: 'general' }).then((general) => {
      const choice = general['general.startScreen'] as SettingValue<'general.startScreen'>
      if (choice === 'lastScreen') {
        if (last !== '/') void router.navigate({ href: last, replace: true })
      } else if (choice !== 'home') {
        void bus.execute(opening[choice]).catch(console.error)
      }
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, when the app starts
  }, [])

  useEffect(() => {
    if (started.current) saveView('app.lastScreen', `${pathname}${searchStr}`)
  }, [pathname, searchStr])
}
