import { builtInNoteTypeIds } from '@keiko/core'
import { z } from 'zod'
import {
  defineCommand,
  settingsSections,
  type PaletteInfo,
  type Route,
  type Services,
  type UiService,
} from '../define.ts'
import { CommandError } from '../errors.ts'

/** The interface to navigate in; an adapter without one (MCP, tests that don't need it) can't. */
function ui(services: Services): UiService {
  if (!services.ui) throw new CommandError('unavailable', 'There is no screen to show')
  return services.ui
}

/** `nav.<screen>.open` for a screen that takes no params. */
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

export const navHomeOpen = open('nav.home.open', 'Go to Home', 'Mod+1', { screen: 'home' })
export const navDecksOpen = open('nav.decks.open', 'Go to Decks', 'Mod+2', { screen: 'decks' })
export const navStatsOpen = open('nav.stats.open', 'Go to Stats', 'Mod+5', { screen: 'stats' })
export const navAiLogOpen = open('nav.aiLog.open', 'Open AI request log', null, {
  screen: 'settings',
  section: 'aiLog',
})
export const navAiOpen = defineCommand({
  id: 'nav.ai.open',
  title: 'Go to Ask AI',
  /** Without a chat, a new one. */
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
export const navMoreOpen = open(
  'nav.more.open',
  'Go to More',
  null,
  { screen: 'more' },
  { listed: false },
)
export const navSettingsOpen = defineCommand({
  id: 'nav.settings.open',
  title: 'Open Settings',
  /** Without a section, the first (on a phone, the index of sections). */
  schema: z.object({ section: z.enum(settingsSections).optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+,',
  async execute(params, ctx) {
    const section = params?.section
    ui(ctx.services).navigate({ screen: 'settings', ...(section ? { section } : {}) })
  },
})

export const navTopicsOpen = defineCommand({
  id: 'nav.topics.open',
  title: 'Go to Topics',
  // A deck shows only its cards' topics (Decks: "All" topics of a deck); without one, every topic.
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

/** The longest query Browse opens on (it's in the screen's URL). */
export const BROWSE_QUERY_MAX = 20_000

export const navBrowseOpen = defineCommand({
  id: 'nav.browse.open',
  title: 'Go to Browse',
  // A query shows those cards (a deck's, a topic's); without one, every card.
  schema: z.object({ query: z.string().max(BROWSE_QUERY_MAX).optional() }).optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+4',
  async execute(params, ctx) {
    const query = params?.query
    ui(ctx.services).navigate({ screen: 'browse', ...(query ? { query } : {}) })
  },
})

export const navDeckOpen = defineCommand({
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

export const navTopicOpen = defineCommand({
  id: 'nav.topic.open',
  palette: { picks: 'topic' },
  title: 'Open topic',
  schema: z.object({ topicId: id }),
  writes: false,
  ai: 'never',
  async execute({ topicId }, ctx) {
    const topic = await ctx.store.get('topics', topicId)
    if (!topic || topic.deleted) throw new CommandError('notFound', `No topic ${topicId}`)
    ui(ctx.services).navigate({ screen: 'topic', topicId })
  },
})

export const navNoteTypeOpen = defineCommand({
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

export const navMaterialOpen = defineCommand({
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

export const navBack = defineCommand({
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
