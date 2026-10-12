import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { Button } from '@keiko/ui-web/components/button'
import { Plus, Search } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import { useRead } from '../read'

/** Where the screen shown sits: its section, then the item open in it. */
function useBreadcrumb(): string[] {
  const { pathname } = useLocation()
  const [, section = '', id] = pathname.split('/')
  const itemId = id ? decodeURIComponent(id) : undefined
  const item = useRead(
    // The item's name; null when it doesn't exist or was deleted.
    async ({ synced }) => {
      if (!itemId) return null
      const row =
        section === 'decks'
          ? await synced.get('decks', itemId)
          : section === 'topics'
            ? await synced.get('topics', itemId)
            : section === 'materials'
              ? await synced.get('materials', itemId)
              : undefined
      if (!row || row.deleted) return null
      return 'name' in row ? row.name : 'path' in row ? row.path : row.title
    },
    [section, itemId],
  )
  const titles: Record<string, string> = {
    '': 'Home',
    decks: 'Decks',
    topics: 'Topics',
    materials: 'Topics',
    browse: 'Browse',
    stats: 'Stats',
    settings: 'Settings',
  }
  const crumbs = [titles[section] ?? 'Home']
  // `undefined` while it's read.
  if (itemId) crumbs.push(item === undefined ? '…' : (item ?? 'Not found'))
  return crumbs
}

export function TopBar() {
  const crumbs = useBreadcrumb()
  return (
    <header className="flex min-h-topbar flex-wrap items-center gap-3 border-b border-line-soft px-7">
      <div className="flex items-center gap-2 text-[13px]">
        {crumbs.map((crumb, i) => (
          <span key={i} className="flex items-center gap-2">
            {i > 0 && <span className="text-faint">/</span>}
            <span className={i === crumbs.length - 1 ? 'text-ink-1' : 'text-ink-4'}>{crumb}</span>
          </span>
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        {/* Search (⌘K) and the New … modals arrive with their screens (W8, W5). */}
        <div
          aria-disabled
          className="flex h-8 w-search max-w-full items-center gap-2 rounded-md border border-line bg-surface pr-2 pl-2.5 text-[13px] text-ink-4"
        >
          <Search className="size-4" />
          <span className="flex-1">Search cards, decks, topics…</span>
          <Shortcut keys="Mod+K" />
        </div>
        <Button variant="outline" size="sm" disabled className="w-new-button">
          <Plus />
          New card
        </Button>
      </div>
    </header>
  )
}
