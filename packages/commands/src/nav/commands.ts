import { builtInNoteTypeIds } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type PaletteInfo } from '../define.ts'
import type { Services } from '../services.ts'
import { adminTabs, settingsSections, type Route, type UiService } from '../ui/types.ts'
import { CommandError } from '../errors.ts'
import { requireTopic } from '../content/lookup.ts'

/** An adapter without one (MCP) can't navigate. */
function ui(services: Services): UiService {
  if (!services.ui) throw new CommandError('unavailable', 'There is no screen to show')
  return services.ui
}

function open<const Id extends string>(
  id: Id,
  title: string,
  keys: string | null,
  route: Route,
  palette?: PaletteInfo,
) {
  return defineCommand({
    id,
    title,
    writes: false,
    ai: 'never',
    ...(keys ? { keys } : {}),
    ...(palette ? { palette } : {}),
    async execute(_params, ctx) {
      ui(ctx.services).navigate(route)
    },
  })
}

const id = z.string().min(1).max(100)

const navHomeOpen = open('nav.home.open', 'Go to Home', 'Mod+1', { screen: 'home' })
const navDecksOpen = open('nav.decks.open', 'Go to Decks', 'Mod+2', { screen: 'decks' })
const navStatsOpen = open('nav.stats.open', 'Go to Stats', 'Mod+5', { screen: 'stats' })
const navAiLogOpen = open('nav.aiLog.open', 'Open AI request log', null, {
  screen: 'settings',
  section: 'aiLog',
})
const navAiOpen = defineCommand({
  id: 'nav.ai.open',
  title: 'Go to Ask AI',
  schema: z.object({ chatId: id.optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+J',
  // With AI off, nothing of it shows (⌘J and the palette included).
  isEnabled: async (ctx) => (await ctx.settings.get('ai.enabled')) === true,
  async execute(params, ctx) {
    const chatId = params?.chatId
    ui(ctx.services).navigate({ screen: 'ai', ...(chatId ? { chatId } : {}) })
  },
})
// More is a phone's screen (its tab bar's), and the palette is for the desktop.
const navMoreOpen = open('nav.more.open', 'Go to More', null, { screen: 'more' }, { listed: false })
const navSettingsOpen = defineCommand({
  id: 'nav.settings.open',
  title: 'Open Settings',
  schema: z.object({ section: z.enum(settingsSections).optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+,',
  async execute(params, ctx) {
    const section = params?.section
    ui(ctx.services).navigate({ screen: 'settings', ...(section ? { section } : {}) })
  },
})

const navAdminOpen = defineCommand({
  id: 'nav.admin.open',
  title: 'Open the server’s admin',
  schema: z.object({ tab: z.enum(adminTabs).optional(), userId: id.optional() }).optional(),
  writes: false,
  ai: 'never',
  palette: { account: true, admin: true },
  async execute(params, ctx) {
    const tab = params?.tab
    const userId = params?.userId
    ui(ctx.services).navigate({
      screen: 'admin',
      ...(tab ? { tab } : {}),
      ...(userId ? { userId } : {}),
    })
  },
})

const navTopicsOpen = defineCommand({
  id: 'nav.topics.open',
  title: 'Go to Topics',
  schema: z.object({ deckId: id.optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+3',
  async execute(params, ctx) {
    const deckId = params?.deckId
    if (deckId) {
      const deck = await ctx.store.get('decks', deckId)
      if (!deck || deck.deleted) throw new CommandError('notFound', `No deck ${deckId}`)
    }
    ui(ctx.services).navigate({ screen: 'topics', ...(deckId ? { deckId } : {}) })
  },
})

/** It's in the screen's URL. */
const BROWSE_QUERY_MAX = 20_000

const navBrowseOpen = defineCommand({
  id: 'nav.browse.open',
  title: 'Go to Browse',
  schema: z.object({ query: z.string().max(BROWSE_QUERY_MAX).optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+4',
  async execute(params, ctx) {
    const query = params?.query
    ui(ctx.services).navigate({ screen: 'browse', ...(query ? { query } : {}) })
  },
})

const navDeckOpen = defineCommand({
  id: 'nav.deck.open',
  palette: { picks: 'deck' },
  title: 'Open deck',
  schema: z.object({ deckId: id }),
  writes: false,
  ai: 'never',
  async execute({ deckId }, ctx) {
    const deck = await ctx.store.get('decks', deckId)
    if (!deck || deck.deleted) throw new CommandError('notFound', `No deck ${deckId}`)
    ui(ctx.services).navigate({ screen: 'deck', deckId })
  },
})

const navTopicOpen = defineCommand({
  id: 'nav.topic.open',
  palette: { picks: 'topic' },
  title: 'Open topic',
  schema: z.object({ topicId: id }),
  writes: false,
  ai: 'never',
  async execute({ topicId }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    ui(ctx.services).navigate({ screen: 'topic', topicId: topic.id })
  },
})

const navNoteTypeOpen = defineCommand({
  id: 'nav.noteType.open',
  palette: { picks: 'noteType' },
  title: 'Open note type',
  schema: z.object({ noteTypeId: id }),
  writes: false,
  ai: 'never',
  async execute({ noteTypeId }, ctx) {
    // Built-in types have no page: they can't change.
    if (builtInNoteTypeIds.has(noteTypeId)) {
      throw new CommandError('failed', 'Built-in note types can’t change: duplicate one instead')
    }
    const type = await ctx.store.get('noteTypes', noteTypeId)
    if (!type || type.deleted) throw new CommandError('notFound', `No note type ${noteTypeId}`)
    ui(ctx.services).navigate({ screen: 'noteType', noteTypeId })
  },
})

const navMaterialOpen = defineCommand({
  id: 'nav.material.open',
  title: 'Open material',
  schema: z.object({ materialId: id }),
  writes: false,
  ai: 'never',
  async execute({ materialId }, ctx) {
    const material = await ctx.store.get('materials', materialId)
    if (!material || material.deleted) {
      throw new CommandError('notFound', `No material ${materialId}`)
    }
    ui(ctx.services).navigate({ screen: 'material', materialId })
  },
})

const navBack = defineCommand({
  id: 'nav.back',
  title: 'Go back',
  writes: false,
  ai: 'never',
  keys: 'Mod+[',
  async execute(_params, ctx) {
    const screens = ui(ctx.services)
    if (!screens.canGoBack()) throw new CommandError('unavailable', 'Nothing to go back to')
    screens.back()
  },
})

export const commands = [
  navHomeOpen,
  navDecksOpen,
  navDeckOpen,
  navTopicsOpen,
  navTopicOpen,
  navMaterialOpen,
  navNoteTypeOpen,
  navBrowseOpen,
  navStatsOpen,
  navMoreOpen,
  navAiLogOpen,
  navAiOpen,
  navSettingsOpen,
  navAdminOpen,
  navBack,
] as const
