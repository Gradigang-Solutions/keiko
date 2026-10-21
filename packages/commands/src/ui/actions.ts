import type { JsonValue } from '@keiko/core'
import { z } from 'zod'
import { entityId } from '../content/lookup.ts'
import {
  browseColumns,
  browseOrders,
  defineCommand,
  editorModes,
  topicFilters,
  topicOrders,
  topicViews,
  statsRanges,
  searchFilters,
  type AvailabilityContext,
  type KeysScope,
  type PaletteInfo,
  type ParamsOut,
  type Schema,
  type UiAction,
} from '../define.ts'
import { CommandError } from '../errors.ts'

/**
 * A `ui.*` command that hands its action to the interface (L H, writes nothing). `action` turns
 * the params into what's asked; the interface holds the state it acts on.
 */
function uiAction<const Id extends `ui.${string}`, S extends Schema = undefined>(
  definition: {
    id: Id
    title: string
    schema?: S
    keys?: string
    keysScope?: KeysScope
    palette?: PaletteInfo
    isEnabled?: (ctx: AvailabilityContext) => boolean | Promise<boolean>
  },
  action: (params: ParamsOut<S>) => UiAction,
) {
  return defineCommand<Id, S>({
    ...definition,
    writes: false,
    ai: 'never',
    async execute(params, ctx) {
      if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
      ctx.services.ui.act(action(params))
    },
  })
}

/** A setting's value: plain JSON. */
const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValue),
    z.record(z.string(), jsonValue),
  ]),
)

/** Drops keys whose value is undefined, so an action carries only what was given. */
const given = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export const uiNewCardOpen = uiAction(
  {
    id: 'ui.newCard.open',
    palette: { group: 'create', listed: true },
    title: 'New card…',
    schema: z
      .object({ deckId: entityId.optional(), topicIds: z.array(entityId).optional() })
      .optional(),
    keys: 'Mod+N',
  },
  (params) => ({ type: 'newCard.open', ...given(params ?? {}) }),
)

export const uiNewDeckOpen = uiAction(
  {
    id: 'ui.newDeck.open',
    palette: { group: 'create', listed: true },
    title: 'New deck…',
    schema: z.object({ parentId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'newDeck.open', ...given(params ?? {}) }),
)

export const uiNewTopicOpen = uiAction(
  {
    id: 'ui.newTopic.open',
    palette: { group: 'create', listed: true },
    title: 'New topic…',
    schema: z.object({ parentId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'newTopic.open', ...given(params ?? {}) }),
)

export const uiPendingChangesOpen = uiAction(
  {
    id: 'ui.pendingChanges.open',
    title: 'Review pending changes',
    // Only while the AI or MCP has changes waiting for the user.
    isEnabled: async (ctx) =>
      (await ctx.store.all('proposals')).some((proposal) => proposal.status === 'pending'),
  },
  () => ({ type: 'pendingChanges.open' }),
)

export const uiCardEditorOpen = uiAction(
  {
    id: 'ui.cardEditor.open',
    title: 'Edit card',
    schema: z.object({ cardId: entityId }),
    keys: 'Mod+E',
    keysScope: 'review',
  },
  ({ cardId }) => ({ type: 'cardEditor.open', cardId }),
)

export const uiCardEditorClose = uiAction(
  {
    id: 'ui.cardEditor.close',
    title: 'Close card editor',
    keys: 'Escape',
    keysScope: 'cardEditor',
  },
  () => ({ type: 'cardEditor.close' }),
)

export const uiEditorPreviewSet = uiAction(
  {
    id: 'ui.editor.preview.set',
    title: 'Set field preview',
    /** Without a mode, the next one: write, split, preview. */
    schema: z.object({ mode: z.enum(editorModes).optional() }).optional(),
    keys: 'Mod+Shift+P',
    keysScope: 'cardForm',
  },
  (params) => ({ type: 'editor.preview.set', ...given(params ?? {}) }),
)

export const uiPageFilterFocus = uiAction(
  { id: 'ui.pageFilter.focus', title: 'Focus page filter', keys: '/' },
  () => ({ type: 'pageFilter.focus' }),
)

export const uiDecksFilterSet = uiAction(
  { id: 'ui.decks.filter.set', title: 'Filter decks', schema: z.object({ text: z.string() }) },
  ({ text }) => ({ type: 'decks.filter.set', text }),
)

export const uiBrowseQuerySet = uiAction(
  { id: 'ui.browse.query.set', title: 'Set card query', schema: z.object({ query: z.string() }) },
  ({ query }) => ({ type: 'browse.query.set', query }),
)

const termParam = z.object({ term: z.string().trim().min(1) })

export const uiBrowseFilterAdd = uiAction(
  { id: 'ui.browse.filter.add', title: 'Add filter', schema: termParam },
  ({ term }) => ({ type: 'browse.filter.add', term }),
)

export const uiBrowseFilterRemove = uiAction(
  { id: 'ui.browse.filter.remove', title: 'Remove filter', schema: termParam },
  ({ term }) => ({ type: 'browse.filter.remove', term }),
)

export const uiBrowseFilterClear = uiAction(
  { id: 'ui.browse.filter.clear', title: 'Clear filters' },
  () => ({ type: 'browse.filter.clear' }),
)

export const uiBrowseSortSet = uiAction(
  {
    id: 'ui.browse.sort.set',
    title: 'Sort cards',
    schema: z.object({ by: z.enum(browseOrders), descending: z.boolean().optional() }),
  },
  (params) => ({ type: 'browse.sort.set', ...given(params) }),
)

export const uiBrowseColumnsSet = uiAction(
  {
    id: 'ui.browse.columns.set',
    title: 'Choose columns',
    schema: z.object({ columns: z.array(z.enum(browseColumns)).min(1) }),
  },
  ({ columns }) => ({ type: 'browse.columns.set', columns: [...new Set(columns)] }),
)

export const uiBrowseSelectionSet = uiAction(
  {
    id: 'ui.browse.selection.set',
    title: 'Select cards',
    /** Without cards, the card in the editor is selected or unselected. */
    schema: z.object({ cardIds: z.array(entityId).optional() }).optional(),
    keys: 'Space',
    keysScope: 'browse',
  },
  (params) => ({ type: 'browse.selection.set', ...given(params ?? {}) }),
)

export const uiBrowseSelectionAll = uiAction(
  { id: 'ui.browse.selection.all', title: 'Select all', keys: 'Mod+A', keysScope: 'browse' },
  () => ({ type: 'browse.selection.all' }),
)

export const uiBrowseSelectionClear = uiAction(
  {
    id: 'ui.browse.selection.clear',
    title: 'Clear selection',
    keys: 'Escape',
    keysScope: 'browse',
  },
  () => ({ type: 'browse.selection.clear' }),
)

export const uiBrowseActiveSet = uiAction(
  {
    id: 'ui.browse.active.set',
    title: 'Show card in editor',
    /** A card, or a step through the list (↓ next, ↑ previous). */
    schema: z.union([
      z.object({ cardId: entityId }),
      z.object({ step: z.union([z.literal(1), z.literal(-1)]) }),
    ]),
  },
  (params) => ({ type: 'browse.active.set', ...params }),
)

export const uiBrowseEditorSet = uiAction(
  {
    id: 'ui.browse.editor.set',
    title: 'Show or hide card editor',
    /** Without a value, it toggles. */
    schema: z.object({ open: z.boolean().optional() }).optional(),
  },
  (params) => ({ type: 'browse.editor.set', ...given(params ?? {}) }),
)

export const uiBrowseEditorResize = uiAction(
  {
    id: 'ui.browse.editor.resize',
    title: 'Resize card editor',
    schema: z.object({ width: z.number().int().min(240).max(4000) }),
  },
  ({ width }) => ({ type: 'browse.editor.resize', width }),
)

export const uiBrowseEditorMaximize = uiAction(
  {
    id: 'ui.browse.editor.maximize',
    title: 'Card editor full screen',
    /** Without a value, it toggles. */
    schema: z.object({ maximized: z.boolean().optional() }).optional(),
  },
  (params) => ({ type: 'browse.editor.maximize', ...given(params ?? {}) }),
)

export const uiTopicsFilterSet = uiAction(
  { id: 'ui.topics.filter.set', title: 'Filter topics', schema: z.object({ text: z.string() }) },
  ({ text }) => ({ type: 'topics.filter.set', text }),
)

export const uiTopicsMaterialFilterSet = uiAction(
  {
    id: 'ui.topics.materialFilter.set',
    title: 'Show topics by material',
    schema: z.object({ filter: z.enum(topicFilters) }),
  },
  ({ filter }) => ({ type: 'topics.materialFilter.set', filter }),
)

export const uiTopicsSortSet = uiAction(
  {
    id: 'ui.topics.sort.set',
    title: 'Sort topics',
    schema: z.object({ by: z.enum(topicOrders), descending: z.boolean().optional() }),
  },
  (params) => ({ type: 'topics.sort.set', ...given(params) }),
)

export const uiTopicsViewSet = uiAction(
  {
    id: 'ui.topics.view.set',
    title: 'Topics view',
    /** Without a view, it toggles. */
    schema: z.object({ view: z.enum(topicViews).optional() }).optional(),
  },
  (params) => ({ type: 'topics.view.set', ...given(params ?? {}) }),
)

export const uiTopicTreeNodeSet = uiAction(
  {
    id: 'ui.topicTree.node.set',
    title: 'Expand/collapse topic',
    /** Without a value, it toggles. */
    schema: z.object({ topicId: entityId, open: z.boolean().optional() }),
  },
  (params) => ({ type: 'topicTree.node.set', ...given(params) }),
)

export const uiProfileEditorOpen = uiAction(
  {
    id: 'ui.profileEditor.open',
    title: 'Edit profile',
    palette: { group: 'sync', listed: true, account: true },
  },
  () => ({ type: 'profileEditor.open' }),
)

export const uiRecoveryKeyReplace = uiAction(
  // A fresh sign-in first (it's you), then the new key, shown once.
  {
    id: 'ui.recoveryKey.replace',
    title: 'New recovery key',
    palette: { group: 'sync', listed: true, account: true },
  },
  () => ({ type: 'recoveryKey.replace' }),
)

export const uiPresetEditorOpen = uiAction(
  {
    id: 'ui.presetEditor.open',
    palette: { group: 'settings', picks: 'preset' },
    title: 'Edit preset',
    schema: z.object({ presetId: entityId }),
  },
  ({ presetId }) => ({ type: 'presetEditor.open', presetId }),
)

/** Review's side panels (02 §5): Material for now; Explain comes with the AI. */
export const reviewPanels = ['material', 'explain'] as const

export const uiReviewPanelSet = uiAction(
  {
    id: 'ui.review.panel.set',
    title: 'Show or hide review panel',
    /** The panel shown already closes. */
    schema: z.object({ panel: z.enum(reviewPanels) }),
    keys: 'R',
    keysScope: 'review',
  },
  ({ panel }) => ({ type: 'review.panel.set', panel }),
)

export const uiReviewPanelClose = uiAction(
  // Esc in Review closes an open panel before it ends the session.
  { id: 'ui.review.panel.close', title: 'Close panel' },
  () => ({ type: 'review.panel.close' }),
)

export const uiSidePanelSet = uiAction(
  {
    id: 'ui.sidePanel.set',
    title: 'Show or hide side panel',
    /** Without a value, it toggles. */
    schema: z.object({ open: z.boolean().optional() }).optional(),
    keys: 'Mod+\\',
  },
  (params) => ({ type: 'sidePanel.set', ...given(params ?? {}) }),
)

export const uiSidebarSet = uiAction(
  {
    id: 'ui.sidebar.set',
    palette: { listed: true },
    title: 'Expand or collapse sidebar',
    /** Expanded, or icons only; without a value, it toggles. */
    schema: z.object({ expanded: z.boolean().optional() }).optional(),
    keys: 'Mod+B',
  },
  (params) => ({ type: 'sidebar.set', ...given(params ?? {}) }),
)

export const uiSidePanelResize = uiAction(
  {
    id: 'ui.sidePanel.resize',
    title: 'Resize side panel',
    schema: z.object({ width: z.number().int().min(160).max(4000) }),
  },
  ({ width }) => ({ type: 'sidePanel.resize', width }),
)

const step = z.union([z.literal(1), z.literal(-1)])

export const uiDocPageSet = uiAction(
  {
    id: 'ui.doc.page.set',
    title: 'Go to page',
    /** A page, or a step (→ next, ← previous). */
    schema: z.union([z.object({ page: z.number().int().min(1) }), z.object({ step })]),
  },
  (params) => ({ type: 'doc.page.set', ...params }),
)

export const uiDocZoomSet = uiAction(
  {
    id: 'ui.doc.zoom.set',
    title: 'Zoom',
    /** A zoom (1 is 100%), or a step in or out. */
    schema: z.union([z.object({ zoom: z.number().min(0.25).max(4) }), z.object({ step })]),
  },
  (params) => ({ type: 'doc.zoom.set', ...params }),
)

export const uiDocSearchSet = uiAction(
  {
    id: 'ui.doc.search.set',
    title: 'Find in document',
    /** Without a value, it opens (and focuses) the search. */
    schema: z.object({ open: z.boolean().optional() }).optional(),
    keys: 'Mod+F',
    keysScope: 'documentViewer',
  },
  (params) => ({ type: 'doc.search.set', ...given(params ?? {}) }),
)

export const uiDocHighlightsSet = uiAction(
  {
    id: 'ui.doc.highlights.set',
    title: 'Show or hide highlights panel',
    /** Without a value, it toggles. */
    schema: z.object({ open: z.boolean().optional() }).optional(),
  },
  (params) => ({ type: 'doc.highlights.set', ...given(params ?? {}) }),
)

export const uiStatsRangeSet = uiAction(
  {
    id: 'ui.stats.range.set',
    title: 'Stats range',
    schema: z.object({ range: z.enum(statsRanges) }),
  },
  ({ range }) => ({ type: 'stats.range.set', range }),
)

export const uiStatsScopeSet = uiAction(
  {
    id: 'ui.stats.scope.set',
    title: 'Stats scope',
    /** A deck, a topic, or neither (everything). */
    schema: z.object({ deckId: entityId.optional(), topicId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'stats.scope.set', ...given(params ?? {}) }),
)

export const uiImportOpen = uiAction(
  {
    id: 'ui.import.open',
    palette: { group: 'create', listed: true },
    title: 'Import…',
    /** An unfinished import to resume; without one, choosing a file. */
    schema: z.object({ importId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'import.open', ...given(params ?? {}) }),
)

/** The Export dialog: the export of Settings → Import & export (a library file, Anki, CSV). */
export const uiExportOpen = uiAction(
  { id: 'ui.export.open', title: 'Export…', palette: { listed: true } },
  () => ({
    type: 'export.open',
  }),
)

export const uiSearchOpen = uiAction(
  {
    id: 'ui.search.open',
    palette: { group: 'navigate', listed: true },
    title: 'Search',
    /** With a query: search for it at once. */
    schema: z.object({ query: z.string().max(500).optional() }).optional(),
    keys: 'Mod+K',
  },
  (params) => ({ type: 'search.open', ...given(params ?? {}) }),
)

export const uiSearchClose = uiAction({ id: 'ui.search.close', title: 'Close search' }, () => ({
  type: 'search.close',
}))

export const uiSearchQuerySet = uiAction(
  {
    id: 'ui.search.query.set',
    title: 'Set search query',
    schema: z.object({ query: z.string().max(500) }),
  },
  ({ query }) => ({ type: 'search.query.set', query }),
)

export const uiSearchFilterSet = uiAction(
  {
    id: 'ui.search.filter.set',
    title: 'Filter search results',
    /** Without a filter, the next one (Tab). */
    schema: z.object({ filter: z.enum(searchFilters).optional() }).optional(),
  },
  (params) => ({ type: 'search.filter.set', ...given(params ?? {}) }),
)

export const uiSearchResultOpen = uiAction(
  { id: 'ui.search.result.open', title: 'Open search result' },
  () => ({ type: 'search.result.open' }),
)

/** Sends what's typed in search to a new Ask AI chat (⌘↵). */
export const uiSearchAskAi = uiAction(
  { id: 'ui.search.askAi', title: 'Ask AI about the search' },
  () => ({ type: 'search.askAi' }),
)

export const uiPaletteOpen = uiAction(
  { id: 'ui.palette.open', title: 'Command palette', keys: 'Mod+P' },
  () => ({ type: 'palette.open' }),
)

export const uiPaletteClose = uiAction({ id: 'ui.palette.close', title: 'Close palette' }, () => ({
  type: 'palette.close',
}))

/** Asks Ask AI, in a new chat, for what's typed in the palette (⌘↵). */
export const uiPaletteAskAi = uiAction(
  { id: 'ui.palette.askAi', title: 'Ask AI from the palette' },
  () => ({ type: 'palette.askAi' }),
)

export const uiSettingPreviewSet = uiAction(
  {
    id: 'ui.settingPreview.set',
    title: 'Preview a setting',
    /** A setting and the value to show it with, without changing it. */
    schema: z.object({ key: z.string().min(1).max(100), value: jsonValue }),
  },
  ({ key, value }) => ({ type: 'settingPreview.set', key, value }),
)

export const uiSettingPreviewClear = uiAction(
  { id: 'ui.settingPreview.clear', title: 'Stop previewing' },
  () => ({ type: 'settingPreview.clear' }),
)
