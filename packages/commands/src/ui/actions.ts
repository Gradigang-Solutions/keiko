import { z } from 'zod'
import { entityId } from '../content/lookup.ts'
import {
  browseColumns,
  browseOrders,
  defineCommand,
  editorModes,
  type KeysScope,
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
  },
  action: (params: ParamsOut<S>) => UiAction,
) {
  return defineCommand<Id, S>({
    ...definition,
    flags: ['L', 'H'],
    writes: 'none',
    async execute(params, ctx) {
      if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
      ctx.services.ui.act(action(params))
    },
  })
}

/** Drops keys whose value is undefined, so an action carries only what was given. */
const given = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export const uiNewCardOpen = uiAction(
  {
    id: 'ui.newCard.open',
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
    title: 'New deck…',
    schema: z.object({ parentId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'newDeck.open', ...given(params ?? {}) }),
)

export const uiNewTopicOpen = uiAction(
  {
    id: 'ui.newTopic.open',
    title: 'New topic…',
    schema: z.object({ parentId: entityId.optional() }).optional(),
  },
  (params) => ({ type: 'newTopic.open', ...given(params ?? {}) }),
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
