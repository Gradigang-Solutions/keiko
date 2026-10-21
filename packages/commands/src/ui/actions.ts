import type { JsonValue } from '@keiko/core'
import { z } from 'zod'
import { entityId } from '../content/lookup.ts'
import {
  defineCommand,
  type AvailabilityContext,
  type KeysScope,
  type PaletteInfo,
  type Schema,
} from '../define.ts'
import { editorModes } from './types.ts'
import { CommandError } from '../errors.ts'

/** Writes nothing: hands `{ type: <id without "ui.">, ...params }` to the interface, which holds the state it acts on. */
function uiAction<const Id extends `ui.${string}`, S extends Schema = undefined>(definition: {
  id: Id
  title: string
  schema?: S
  keys?: string
  keysScope?: KeysScope
  palette?: PaletteInfo
  isEnabled?: (ctx: AvailabilityContext) => boolean | Promise<boolean>
}) {
  return defineCommand<Id, S>({
    ...definition,
    writes: false,
    ai: 'never',
    async execute(params, ctx) {
      if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
      ctx.services.ui.act({ type: definition.id.slice(3), ...given(params ?? {}) } as UiAction)
    },
  })
}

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

const given = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

const uiNewCardOpen = uiAction({
  id: 'ui.newCard.open',
  palette: { group: 'create', listed: true },
  title: 'New card…',
  schema: z
    .object({
      deckId: entityId.optional(),
      topicIds: z.array(entityId).optional(),
      front: z.string().optional(),
      highlightId: entityId.optional(),
    })
    .optional(),
  keys: 'Mod+N',
})

const uiNewDeckOpen = uiAction({
  id: 'ui.newDeck.open',
  palette: { group: 'create', listed: true },
  title: 'New deck…',
  schema: z.object({ parentId: entityId.optional() }).optional(),
})

const uiNewTopicOpen = uiAction({
  id: 'ui.newTopic.open',
  palette: { group: 'create', listed: true },
  title: 'New topic…',
  schema: z.object({ parentId: entityId.optional() }).optional(),
})

const uiPendingChangesOpen = uiAction({
  id: 'ui.pendingChanges.open',
  title: 'Review pending changes',
  isEnabled: async (ctx) =>
    (await ctx.store.all('proposals')).some((proposal) => proposal.status === 'pending'),
})

const uiCardEditorOpen = uiAction({
  id: 'ui.cardEditor.open',
  title: 'Edit card',
  schema: z.object({ cardId: entityId }),
  keys: 'Mod+E',
  keysScope: 'review',
})

const uiCardEditorClose = uiAction({
  id: 'ui.cardEditor.close',
  title: 'Close card editor',
  keys: 'Escape',
  keysScope: 'cardEditor',
})

const uiEditorPreviewSet = uiAction({
  id: 'ui.editor.preview.set',
  title: 'Set field preview',
  schema: z.object({ mode: z.enum(editorModes).optional() }).optional(),
  keys: 'Mod+Shift+P',
  keysScope: 'cardForm',
})

const uiPageFilterFocus = uiAction({
  id: 'ui.pageFilter.focus',
  title: 'Focus page filter',
  keys: '/',
})

const uiBrowseSelectionSet = uiAction({
  id: 'ui.browse.selection.set',
  title: 'Select cards',
  schema: z.object({ cardIds: z.array(entityId).optional() }).optional(),
  keys: 'Space',
  keysScope: 'browse',
})

const uiBrowseSelectionAll = uiAction({
  id: 'ui.browse.selection.all',
  title: 'Select all',
  keys: 'Mod+A',
  keysScope: 'browse',
})

const uiBrowseSelectionClear = uiAction({
  id: 'ui.browse.selection.clear',
  title: 'Clear selection',
  keys: 'Escape',
  keysScope: 'browse',
})

const uiProfileEditorOpen = uiAction({
  id: 'ui.profileEditor.open',
  title: 'Edit profile',
  palette: { group: 'sync', listed: true, account: true },
})

const uiRecoveryKeyReplace = uiAction(
  // A fresh sign-in first (it's you), then the new key, shown once.
  {
    id: 'ui.recoveryKey.replace',
    title: 'New recovery key',
    palette: { group: 'sync', listed: true, account: true },
  },
)

const uiPresetEditorOpen = uiAction({
  id: 'ui.presetEditor.open',
  palette: { group: 'settings', picks: 'preset' },
  title: 'Edit preset',
  schema: z.object({ presetId: entityId }),
})

export const reviewPanels = ['material', 'explain'] as const

const uiReviewPanelSet = uiAction({
  id: 'ui.review.panel.set',
  title: 'Show or hide review panel',
  schema: z.object({ panel: z.enum(reviewPanels) }),
  keys: 'R',
  keysScope: 'review',
})

const uiSidePanelSet = uiAction({
  id: 'ui.sidePanel.set',
  title: 'Show or hide side panel',
  schema: z.object({ open: z.boolean().optional() }).optional(),
  keys: 'Mod+\\',
})

const uiSidebarSet = uiAction({
  id: 'ui.sidebar.set',
  palette: { listed: true },
  title: 'Expand or collapse sidebar',
  schema: z.object({ expanded: z.boolean().optional() }).optional(),
  keys: 'Mod+B',
})

const uiDocSearchSet = uiAction({
  id: 'ui.doc.search.set',
  title: 'Find in document',
  schema: z.object({ open: z.boolean().optional() }).optional(),
  keys: 'Mod+F',
  keysScope: 'documentViewer',
})

const uiImportOpen = uiAction({
  id: 'ui.import.open',
  palette: { group: 'create', listed: true },
  title: 'Import…',
  schema: z.object({ importId: entityId.optional() }).optional(),
})

const uiExportOpen = uiAction({ id: 'ui.export.open', title: 'Export…', palette: { listed: true } })

const uiSearchOpen = uiAction({
  id: 'ui.search.open',
  palette: { group: 'navigate', listed: true },
  title: 'Search',
  schema: z.object({ query: z.string().max(500).optional() }).optional(),
  keys: 'Mod+K',
})

const uiPaletteOpen = uiAction({ id: 'ui.palette.open', title: 'Command palette', keys: 'Mod+P' })

const uiSettingPreviewSet = uiAction({
  id: 'ui.settingPreview.set',
  title: 'Preview a setting',
  schema: z.object({ key: z.string().min(1).max(100), value: jsonValue }),
})

const uiSettingPreviewClear = uiAction({ id: 'ui.settingPreview.clear', title: 'Stop previewing' })

export const commands = [
  uiNewCardOpen,
  uiNewDeckOpen,
  uiNewTopicOpen,
  uiPendingChangesOpen,
  uiCardEditorOpen,
  uiCardEditorClose,
  uiEditorPreviewSet,
  uiPageFilterFocus,
  uiBrowseSelectionSet,
  uiBrowseSelectionAll,
  uiBrowseSelectionClear,
  uiSidePanelSet,
  uiSidebarSet,
  uiReviewPanelSet,
  uiProfileEditorOpen,
  uiRecoveryKeyReplace,
  uiPresetEditorOpen,
  uiDocSearchSet,
  uiImportOpen,
  uiExportOpen,
  uiSearchOpen,
  uiPaletteOpen,
  uiSettingPreviewSet,
  uiSettingPreviewClear,
] as const

type ActionOf<C> = C extends { id: `ui.${infer Type}`; schema: infer S }
  ? { type: Type } & (S extends z.ZodType ? NonNullable<z.output<S>> : unknown)
  : never

/** With no value, an action acts on what the screen shows. */
export type UiAction = ActionOf<(typeof commands)[number]>
