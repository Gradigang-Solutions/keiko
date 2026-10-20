import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { Button } from '@keiko/ui-web/components/button'
import { settingsSections, type SettingsSection } from '@keiko/commands'
import { TOPIC_SEPARATOR } from '@keiko/core'
import { cn } from 'cn'
import { PanelLeft, Plus, Search } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import type { MessageKey } from '@keiko/i18n'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQueries, useSettingValue } from '@/lib/read'
import { useView } from '@/lib/views'

const sectionTitles: Record<SettingsSection, MessageKey> = {
  general: 'settings.general',
  review: 'settings.review',
  ai: 'settings.ai',
  aiLog: 'settings.aiLog',
  appearance: 'settings.appearance',
  noteTypes: 'settings.noteTypes',
  shortcuts: 'settings.shortcuts',
  sync: 'settings.sync',
  connectedApps: 'settings.connectedApps',
  data: 'settings.data',
  history: 'settings.history',
}

const run = (execute: () => Promise<unknown>) => () => void execute().catch(console.error)

interface Crumb {
  text: string
  /** The user's own name for it (shown in its own direction). */
  item: boolean
  /** What clicking it opens; the last crumb, and plain sections, open nothing. */
  run?: () => void
}

/**
 * Where the screen shown sits: its section, then the item open in it (the user's name for it,
 * in its own direction). A topic, or a document of one, shows each level of its tag, each
 * opening its topic.
 */
function useBreadcrumb(): { crumbs: Crumb[]; topicId: string | null; panel: boolean } {
  const t = useT()
  const { bus } = useDevice()
  const { pathname } = useLocation()
  const [, section = '', id, sub] = pathname.split('/')
  const itemId = id ? decodeURIComponent(id) : undefined
  // A note type's page, under Settings → Note types.
  const noteTypeId =
    section === 'settings' && id === 'noteTypes' && sub ? decodeURIComponent(sub) : null
  const item = useQueries(
    // The item's name, and for a topic or material the topic's levels; null when it doesn't
    // exist or was deleted.
    async (ask) => {
      if (noteTypeId) {
        const type = await ask('noteType.get', { noteTypeId }).catch(() => null)
        return type ? { name: type.name, levels: null, topicId: null, panel: false } : null
      }
      if (section === 'ai') {
        // A chat's title; a new chat (or one not here yet) is a new chat.
        const chat = itemId ? await ask('ai.chat.get', { chatId: itemId }).catch(() => null) : null
        return { name: chat?.chat.title || null, levels: null, topicId: null, panel: true }
      }
      if (!itemId) return null
      if (section === 'topics' || section === 'materials') {
        const material =
          section === 'materials'
            ? await ask('topic.material.get', { materialId: itemId, text: false }).catch(() => null)
            : null
        if (section === 'materials' && !material) return null
        const topicId = material ? material.topicId : itemId
        const topics = await ask('topic.paths.list')
        const topic = topics.find((row) => row.id === topicId)
        if (!topic) return null
        const byPath = new Map(topics.map((row) => [row.path, row.id]))
        const segments = topic.path.split(TOPIC_SEPARATOR)
        const levels = segments.map((name, i) => ({
          name,
          topicId: byPath.get(segments.slice(0, i + 1).join(TOPIC_SEPARATOR)) ?? null,
        }))
        return {
          name: material?.title ?? null,
          levels,
          topicId,
          panel: !material || material.kind === 'document',
        }
      }
      if (section !== 'decks') return null
      const deck = await ask('deck.get', { deckId: itemId }).catch(() => null)
      return deck ? { name: deck.name, levels: null, topicId: null, panel: false } : null
    },
    [section, itemId, noteTypeId],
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
    ai: 'screen.ai',
  }
  const topical = section === 'topics' || section === 'materials'
  const crumbs: Crumb[] = [
    {
      text: t(titles[section] ?? 'screen.home'),
      item: false,
      ...(topical && itemId ? { run: run(() => bus.execute('nav.topics.open')) } : {}),
    },
  ]
  // A section of Settings: its name, under Settings (which opens the first).
  const settingsSection =
    section === 'settings' && itemId && (settingsSections as readonly string[]).includes(itemId)
      ? (itemId as SettingsSection)
      : null
  if (settingsSection) {
    crumbs[0]!.run = run(() => bus.execute('nav.settings.open'))
    crumbs.push({
      text: t(sectionTitles[settingsSection]),
      item: false,
      ...(noteTypeId
        ? { run: run(() => bus.execute('nav.settings.open', { section: 'noteTypes' })) }
        : {}),
    })
    if (noteTypeId) crumbs.push({ text: item?.name ?? '…', item: true })
  }
  // Ask AI: the chat open, or a new one.
  else if (section === 'ai') {
    crumbs[0]!.run = run(() => bus.execute('nav.ai.open'))
    crumbs.push({ text: item?.name ?? t('ask.newChat'), item: Boolean(item?.name) })
  }
  // `undefined` while it's read; null when it doesn't exist or was deleted.
  else if (itemId) {
    if (item === undefined) crumbs.push({ text: '…', item: false })
    else if (item === null) crumbs.push({ text: t('screen.notFound'), item: false })
    else {
      for (const level of item.levels ?? []) {
        const topicId = level.topicId
        crumbs.push({
          text: level.name,
          item: true,
          ...(topicId ? { run: run(() => bus.execute('nav.topic.open', { topicId })) } : {}),
        })
      }
      if (item.name !== null) crumbs.push({ text: item.name, item: true })
    }
  }
  // The last crumb is where you are.
  const last = crumbs.at(-1)
  if (last) delete last.run
  return {
    crumbs,
    topicId: item ? item.topicId : null,
    panel: Boolean(item?.panel),
  }
}

/** The top bar: the breadcrumb, then search (⌘K, which arrives with its screen) and New card. */
export function TopBar() {
  const t = useT()
  const { bus } = useDevice()
  const { pathname } = useLocation()
  const { crumbs, topicId, panel } = useBreadcrumb()
  // Ask AI's own bar (New chat, the chat list's toggle), unless AI is off.
  const aiOn = useSettingValue('ai.enabled') === true
  const onAi = pathname === '/ai' || pathname.startsWith('/ai/')
  const asking = onAi && aiOn
  const topicPanel = useView('topic.sidePanel')
  const chatList = useView('ai.chatList')
  const settingsMenu = useView('settings.menu')
  // Settings' sections, not a note type's page (which has no section list).
  const [, screen, , sub] = pathname.split('/')
  const onSettings = screen === 'settings' && !sub
  const panelOpen = asking ? chatList : onSettings ? settingsMenu : topicPanel
  const panelLabel = asking ? 'ask.showChats' : onSettings ? 'settings.showMenu' : 'topic.showTree'
  const topical = pathname.startsWith('/topics') || pathname.startsWith('/materials')
  return (
    <header className="flex min-h-topbar flex-wrap items-center gap-3 border-b border-line-soft px-7">
      {(panel || onSettings) && (aiOn || !onAi) && (
        <button
          type="button"
          aria-label={t(panelLabel)}
          aria-pressed={panelOpen}
          title={t(panelLabel)}
          className={cn(
            '-ms-2 flex size-8 items-center justify-center border-e border-line-soft pe-1 text-ink-3 hover:text-ink-1',
            // Settings' sections show at every width; the tree and the chats from lg.
            !onSettings && 'max-lg:hidden',
          )}
          onClick={() => void bus.execute('ui.sidePanel.set').catch(console.error)}
        >
          <PanelLeft className="size-4 rtl:-scale-x-100" />
        </button>
      )}
      <nav
        aria-label={t('shell.breadcrumb')}
        className="flex min-w-0 items-center gap-2 text-[13px]"
      >
        {crumbs.map((crumb, i) => (
          <span key={i} className="flex min-w-0 items-center gap-2">
            {i > 0 && <span className="text-faint">/</span>}
            {crumb.run ? (
              <button
                type="button"
                dir={crumb.item ? 'auto' : undefined}
                className="truncate text-ink-4 hover:text-ink-1"
                onClick={crumb.run}
              >
                {crumb.text}
              </button>
            ) : (
              <span
                dir={crumb.item ? 'auto' : undefined}
                aria-current={i === crumbs.length - 1 ? 'page' : undefined}
                className={cn('truncate', i === crumbs.length - 1 ? 'text-ink-1' : 'text-ink-4')}
              >
                {crumb.text}
              </span>
            )}
          </span>
        ))}
      </nav>
      <div className="ms-auto flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="flex h-8 w-search max-w-full items-center gap-2 rounded-md border border-line bg-surface pe-2 ps-2.5 text-start text-[13px] text-ink-4 hover:border-ink-4/40"
          onClick={() => void bus.execute('ui.search.open').catch(console.error)}
        >
          <Search className="size-4" />
          <span className="flex-1">{t('shell.searchPlaceholder')}</span>
          <Shortcut keys="Mod+K" />
        </button>
        {asking ? (
          <Button
            variant="outline"
            size="sm"
            className="min-w-new-button"
            // A chat of its own: Ask AI alone reopens the last one.
            onClick={() =>
              void bus.execute('nav.ai.open', { chatId: crypto.randomUUID() }).catch(console.error)
            }
          >
            <Plus />
            {t('ask.newChat')}
          </Button>
        ) : topical ? (
          <Button
            variant="outline"
            size="sm"
            className="min-w-new-button"
            onClick={() =>
              void bus
                .execute('ui.newTopic.open', topicId ? { parentId: topicId } : undefined)
                .catch(console.error)
            }
          >
            <Plus />
            {t('newTopic.title')}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="min-w-new-button"
            onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}
          >
            <Plus />
            {t('shell.newCard')}
          </Button>
        )}
      </div>
    </header>
  )
}
