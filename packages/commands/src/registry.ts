import {
  accountDelete,
  accountProfileUpdate,
  accountSignIn,
  accountSignOut,
  accountUseOffline,
  deviceList,
  accountGet,
  deviceRegister,
  deviceRemove,
} from './account/commands.ts'
import * as ai from './ai/commands.ts'
import { backupCreate, backupDelete, backupList, backupRestore } from './backup/commands.ts'
import { exportRun, statsExport } from './export/commands.ts'
import { libraryExport, libraryImport } from './library/commands.ts'
import { appRedo, appUndo } from './app/commands.ts'
import { commandList } from './command/queries.ts'
import * as nav from './nav/commands.ts'
import { uiHomeDeckSortSet, uiSyncSummaryOpen } from './ui/commands.ts'
import {
  uiNewCardOpen,
  uiNewDeckOpen,
  uiNewTopicOpen,
  uiCardEditorOpen,
  uiCardEditorClose,
  uiEditorPreviewSet,
  uiPageFilterFocus,
  uiDecksFilterSet,
  uiBrowseQuerySet,
  uiBrowseFilterAdd,
  uiBrowseFilterRemove,
  uiBrowseFilterClear,
  uiBrowseSortSet,
  uiBrowseColumnsSet,
  uiBrowseSelectionSet,
  uiBrowseSelectionAll,
  uiBrowseSelectionClear,
  uiBrowseActiveSet,
  uiBrowseEditorSet,
  uiBrowseEditorResize,
  uiBrowseEditorMaximize,
  uiTopicsFilterSet,
  uiTopicsMaterialFilterSet,
  uiTopicsSortSet,
  uiTopicsViewSet,
  uiTopicTreeNodeSet,
  uiSidePanelSet,
  uiReviewPanelSet,
  uiReviewPanelClose,
  uiProfileEditorOpen,
  uiRecoveryKeyReplace,
  uiPresetEditorOpen,
  uiDocPageSet,
  uiDocZoomSet,
  uiDocSearchSet,
  uiDocHighlightsSet,
  uiStatsRangeSet,
  uiStatsScopeSet,
  uiImportOpen,
  uiSearchOpen,
  uiSearchClose,
  uiSearchQuerySet,
  uiSearchFilterSet,
  uiSearchResultOpen,
  uiPaletteOpen,
  uiPaletteClose,
  uiSettingPreviewSet,
  uiSettingPreviewClear,
} from './ui/actions.ts'
import * as cards from './content/cards.ts'
import * as notes from './content/notes.ts'
import * as presets from './content/presets.ts'
import * as noteTypes from './content/noteTypes.ts'
import * as decks from './content/decks.ts'
import * as contentQueries from './content/queries.ts'
import * as importCommands from './import/commands.ts'
import * as importQueries from './import/queries.ts'
import * as materialQueries from './content/materialQueries.ts'
import * as material from './content/material.ts'
import * as media from './content/media.ts'
import * as topics from './content/topics.ts'
import * as proposals from './proposal/commands.ts'
import * as review from './review/commands.ts'
import * as reviewQueries from './review/queries.ts'
import * as stats from './stats/queries.ts'
import * as sync from './sync/commands.ts'
import type {
  AnyCommand,
  AnyQuery,
  CommandDefinition,
  ParamsIn,
  QueryDefinition,
} from './define.ts'
import { settingsCommands, type SettingsCommandMap } from './settings/commands.ts'
import { settingsGet } from './settings/queries.ts'
import { shortcutReset, shortcutUpdate } from './shortcut/commands.ts'
import { onboardingComplete, onboardingSkip } from './onboarding/commands.ts'

/** Commands defined one by one. Add new ones here; the typed map below follows. */
const definedCommands = [
  appUndo,
  appRedo,
  nav.navHomeOpen,
  nav.navDecksOpen,
  nav.navDeckOpen,
  nav.navTopicsOpen,
  nav.navTopicOpen,
  nav.navMaterialOpen,
  nav.navBrowseOpen,
  nav.navStatsOpen,
  nav.navMoreOpen,
  nav.navAiLogOpen,
  nav.navSettingsOpen,
  nav.navBack,
  uiSyncSummaryOpen,
  uiHomeDeckSortSet,
  uiNewCardOpen,
  uiNewDeckOpen,
  uiNewTopicOpen,
  uiCardEditorOpen,
  uiCardEditorClose,
  uiEditorPreviewSet,
  uiPageFilterFocus,
  uiDecksFilterSet,
  uiBrowseQuerySet,
  uiBrowseFilterAdd,
  uiBrowseFilterRemove,
  uiBrowseFilterClear,
  uiBrowseSortSet,
  uiBrowseColumnsSet,
  uiBrowseSelectionSet,
  uiBrowseSelectionAll,
  uiBrowseSelectionClear,
  uiBrowseActiveSet,
  uiBrowseEditorSet,
  uiBrowseEditorResize,
  uiBrowseEditorMaximize,
  uiTopicsFilterSet,
  uiTopicsMaterialFilterSet,
  uiTopicsSortSet,
  uiTopicsViewSet,
  uiTopicTreeNodeSet,
  uiSidePanelSet,
  uiReviewPanelSet,
  uiReviewPanelClose,
  uiProfileEditorOpen,
  uiRecoveryKeyReplace,
  uiPresetEditorOpen,
  uiDocPageSet,
  uiDocZoomSet,
  uiDocSearchSet,
  uiDocHighlightsSet,
  uiStatsRangeSet,
  uiStatsScopeSet,
  uiImportOpen,
  uiSearchOpen,
  uiSearchClose,
  uiSearchQuerySet,
  uiSearchFilterSet,
  uiSearchResultOpen,
  uiPaletteOpen,
  uiPaletteClose,
  uiSettingPreviewSet,
  uiSettingPreviewClear,
  onboardingComplete,
  onboardingSkip,
  shortcutUpdate,
  shortcutReset,
  noteTypes.noteTypeCreate,
  noteTypes.noteTypeRename,
  noteTypes.noteTypeUpdate,
  noteTypes.noteTypeDelete,
  noteTypes.noteTypeFieldAdd,
  noteTypes.noteTypeFieldRename,
  noteTypes.noteTypeFieldRemove,
  noteTypes.noteTypeTemplateAdd,
  noteTypes.noteTypeTemplateRemove,
  notes.noteCreate,
  notes.noteUpdate,
  notes.noteTagsUpdate,
  notes.noteDelete,
  notes.noteTypeSet,
  cards.cardMove,
  cards.cardDelete,
  cards.cardSuspend,
  cards.cardUnsuspend,
  cards.cardBury,
  cards.cardFlag,
  cards.cardForget,
  cards.cardDueDateSet,
  cards.cardDeckSet,
  decks.deckCreate,
  decks.deckRename,
  decks.deckColorSet,
  decks.deckMove,
  decks.deckDelete,
  decks.deckSettingsUpdate,
  decks.deckSettingsReset,
  decks.deckPresetSet,
  presets.presetCreate,
  presets.presetRename,
  presets.presetUpdate,
  presets.presetDelete,
  topics.topicCreate,
  topics.topicUpdate,
  topics.topicRename,
  topics.topicMerge,
  topics.topicDelete,
  topics.topicSummaryUpdate,
  topics.topicPin,
  topics.topicUnpin,
  review.reviewStart,
  review.reviewReveal,
  review.reviewGrade,
  review.reviewEnd,
  review.reviewEventRecord,
  media.mediaAdd,
  material.materialAdd,
  material.materialUpdate,
  material.materialRename,
  material.materialMove,
  material.materialRemove,
  material.highlightCreate,
  material.highlightUpdate,
  material.highlightDelete,
  material.docCardCreate,
  proposals.proposalItemAccept,
  proposals.proposalItemReject,
  proposals.proposalItemUpdate,
  proposals.proposalApply,
  proposals.proposalDiscard,
  sync.syncRun,
  sync.syncIncomingApply,
  sync.syncConflictResolve,
  sync.syncConflictResolveAll,
  sync.syncLocalDiscard,
  sync.syncRemoteOverwrite,
  importCommands.importRun,
  importCommands.importAbort,
  accountProfileUpdate,
  accountSignIn,
  accountUseOffline,
  accountSignOut,
  accountDelete,
  deviceRegister,
  deviceRemove,
  backupCreate,
  ai.aiProviderConnect,
  ai.aiProviderDisconnect,
  ai.aiProviderTest,
  ai.aiLogExport,
  exportRun,
  statsExport,
  libraryExport,
  libraryImport,
  backupRestore,
  backupDelete,
] as const

/**
 * AI changes to data are always proposals: a synced command is P (proposed when the AI or MCP
 * calls it), H (only a person may run it) or D (destructive, never exposed to the AI). Settings
 * are the documented exception.
 */
function assertProposedOrHidden(command: AnyCommand): AnyCommand {
  const { flags, id } = command
  // Where it writes: synced data, this device's, or nothing here (the server's).
  const where = (['S', 'L', 'R'] as const).filter((flag) => flags.includes(flag))
  if (where.length !== 1) throw new Error(`${id} must be exactly one of S, L or R`)
  if (flags.includes('R') && command.writes !== 'none') {
    throw new Error(`${id} is remote (R), so it writes nothing on the device`)
  }
  const guarded = flags.includes('P') || flags.includes('H') || flags.includes('D')
  if (flags.includes('S') && !guarded && !id.startsWith('settings.')) {
    throw new Error(`${id} changes synced data, so it must be P, H or D`)
  }
  return command
}

/** Every registered command. */
export const commands: readonly AnyCommand[] = [...definedCommands, ...settingsCommands].map(
  assertProposedOrHidden,
)

/** Every registered query. */
const definedQueries = [
  commandList,
  deviceList,
  accountGet,
  backupList,
  ai.aiProviderList,
  ai.aiModelList,
  ai.aiRequestList,
  ai.aiUsageGet,
  settingsGet,
  presets.presetList,
  presets.presetGet,
  noteTypes.noteTypeList,
  noteTypes.noteTypeGet,
  contentQueries.cardGet,
  contentQueries.cardSearch,
  contentQueries.cardCount,
  contentQueries.deckList,
  contentQueries.deckGet,
  contentQueries.topicTreeGet,
  contentQueries.topicList,
  contentQueries.topicGet,
  contentQueries.searchResultsGet,
  contentQueries.cardFaceGet,
  contentQueries.cardList,
  contentQueries.entityNamesGet,
  contentQueries.topicPathsList,
  reviewQueries.reviewQueueGet,
  reviewQueries.reviewForecastGet,
  reviewQueries.reviewIntervalsGet,
  reviewQueries.reviewSessionGet,
  reviewQueries.reviewSessionList,
  reviewQueries.reviewStreakGet,
  reviewQueries.cardHistoryGet,
  reviewQueries.reviewCurrentGet,
  reviewQueries.reviewRescheduleCount,
  reviewQueries.reviewSessionStateGet,
  reviewQueries.cardTimelineGet,
  stats.statsSummaryGet,
  stats.statsHeatmapGet,
  stats.statsRetentionGet,
  stats.statsAnswersGet,
  stats.statsTimeGet,
  stats.statsByDeckGet,
  stats.statsByTopicGet,
  stats.topicWeakSpotsGet,
  materialQueries.materialList,
  materialQueries.materialGet,
  materialQueries.highlightList,
  proposals.proposalGet,
  proposals.proposalList,
  sync.syncStatusGet,
  sync.syncIncomingGet,
  sync.syncConflictList,
  importQueries.importInspect,
  importQueries.importGet,
  importQueries.importList,
] as const
export const queries: readonly AnyQuery[] = definedQueries

type EntryOf<C> =
  C extends CommandDefinition<string, infer S, infer R, infer _P>
    ? { params: ParamsIn<S>; result: R }
    : C extends QueryDefinition<string, infer S, infer R>
      ? { params: ParamsIn<S>; result: R }
      : never

/** Command id → params and result, checked at compile time by `bus.execute`. */
export type CommandMap = {
  [C in (typeof definedCommands)[number] as C['id']]: EntryOf<C>
} & SettingsCommandMap
export type CommandId = keyof CommandMap

/** Query id → params and result, checked at compile time by `bus.query`. */
export type QueryMap = { [Q in (typeof definedQueries)[number] as Q['id']]: EntryOf<Q> }
export type QueryId = keyof QueryMap
