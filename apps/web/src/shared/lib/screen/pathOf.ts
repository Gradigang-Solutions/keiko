import type { Route } from '@keiko/commands'

export function pathOf(route: Route): string {
  switch (route.screen) {
    case 'home':
      return '/'
    case 'decks':
      return '/decks'
    case 'deck':
      return `/decks/${encodeURIComponent(route.deckId)}`
    case 'topics':
      return route.deckId ? `/topics?deck=${encodeURIComponent(route.deckId)}` : '/topics'
    case 'topic':
      return `/topics/${encodeURIComponent(route.topicId)}`
    case 'material':
      return `/materials/${encodeURIComponent(route.materialId)}`
    case 'browse':
      return route.query ? `/browse?q=${encodeURIComponent(route.query)}` : '/browse'
    case 'stats':
      return '/stats'
    case 'settings':
      return route.section ? `/settings/${route.section}` : '/settings'
    case 'noteType':
      return `/settings/noteTypes/${encodeURIComponent(route.noteTypeId)}`
    case 'more':
      return '/more'
    case 'ai':
      return route.chatId ? `/ai/${encodeURIComponent(route.chatId)}` : '/ai'
    case 'admin':
      if (route.userId) return `/admin/accounts/${encodeURIComponent(route.userId)}`
      return route.tab && route.tab !== 'overview' ? `/admin/${route.tab}` : '/admin'
  }
}
