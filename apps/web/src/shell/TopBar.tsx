import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { Button } from '@keiko/ui-web/components/button'
import { Plus, Search } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import type { MessageKey } from '@keiko/i18n'
import { useDevice } from '../deviceContext'
import { useT } from '../language'
import { useRead } from '../read'

/** Where the screen shown sits: its section, then the item open in it (the user's name for it, in its own direction). */
function useBreadcrumb(): { text: string; item: boolean }[] {
  const t = useT()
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
  const titles: Record<string, MessageKey> = {
    '': 'screen.home',
    decks: 'screen.decks',
    topics: 'screen.topics',
    materials: 'screen.topics',
    browse: 'screen.browse',
    stats: 'screen.stats',
    settings: 'screen.settings',
    more: 'shell.more',
  }
  const crumbs = [{ text: t(titles[section] ?? 'screen.home'), item: false }]
  // `undefined` while it's read; null when it doesn't exist or was deleted.
  if (itemId) {
    crumbs.push(
      item === undefined
        ? { text: '…', item: false }
        : item === null
          ? { text: t('screen.notFound'), item: false }
          : { text: item, item: true },
    )
  }
  return crumbs
}

/** The top bar: the breadcrumb, then search (⌘K, which arrives with its screen) and New card. */
export function TopBar() {
  const t = useT()
  const { bus } = useDevice()
  const crumbs = useBreadcrumb()
  return (
    <header className="flex min-h-topbar flex-wrap items-center gap-3 border-b border-line-soft px-7">
      <div className="flex items-center gap-2 text-[13px]">
        {crumbs.map((crumb, i) => (
          <span key={i} className="flex items-center gap-2">
            {i > 0 && <span className="text-faint">/</span>}
            <span
              dir={crumb.item ? 'auto' : undefined}
              className={i === crumbs.length - 1 ? 'text-ink-1' : 'text-ink-4'}
            >
              {crumb.text}
            </span>
          </span>
        ))}
      </div>
      <div className="ms-auto flex flex-wrap items-center gap-3">
        <div
          aria-disabled
          className="flex h-8 w-search max-w-full items-center gap-2 rounded-md border border-line bg-surface pe-2 ps-2.5 text-[13px] text-ink-4"
        >
          <Search className="size-4" />
          <span className="flex-1">{t('shell.searchPlaceholder')}</span>
          <Shortcut keys="Mod+K" />
        </div>
        <Button
          variant="outline"
          size="sm"
          className="min-w-new-button"
          onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}
        >
          <Plus />
          {t('shell.newCard')}
        </Button>
      </div>
    </header>
  )
}
