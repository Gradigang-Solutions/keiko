import { BarChart3, Home, Layers, Menu, Search, Settings, Sparkles, Tags } from 'lucide-react'

export const sidebarScreens = [
  { command: 'nav.home.open', label: 'screen.home', icon: Home, path: '/' },
  { command: 'nav.decks.open', label: 'screen.decks', icon: Layers, path: '/decks' },
  { command: 'nav.topics.open', label: 'screen.topics', icon: Tags, path: '/topics' },
  { command: 'nav.browse.open', label: 'screen.browse', icon: Search, path: '/browse' },
  { command: 'nav.stats.open', label: 'screen.stats', icon: BarChart3, path: '/stats' },
  { command: 'nav.ai.open', label: 'screen.ai', icon: Sparkles, path: '/ai' },
] as const

export const settingsScreen = {
  command: 'nav.settings.open',
  label: 'screen.settings',
  icon: Settings,
  path: '/settings',
} as const

export type Screen = (typeof sidebarScreens)[number] | typeof settingsScreen

export const tabScreens = [
  { command: 'nav.home.open', label: 'screen.home', icon: Home, path: '/' },
  { command: 'nav.decks.open', label: 'screen.decks', icon: Layers, path: '/decks' },
  { command: 'nav.topics.open', label: 'screen.topics', icon: Tags, path: '/topics' },
  // Short: "Ask AI" runs long in most languages.
  { command: 'nav.ai.open', label: 'shell.tabAi', icon: Sparkles, path: '/ai' },
  { command: 'nav.more.open', label: 'shell.more', icon: Menu, path: '/more' },
] as const

const underMore = ['/more', '/browse', '/stats', '/settings']

export const isWithin = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)

export const isCurrentTab = (pathname: string, path: string) =>
  path === '/more' ? underMore.some((p) => isWithin(pathname, p)) : isWithin(pathname, path)
