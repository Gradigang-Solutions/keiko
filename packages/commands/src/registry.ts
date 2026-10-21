import {
  accountDelete,
  accountProfileUpdate,
  accountSignIn,
  accountSignOut,
  accountUseOffline,
  connectionList,
  deviceList,
  accountGet,
  deviceRegister,
  connectionRemove,
  deviceRemove,
} from './account/commands.ts'
import type { Paged } from './paging.ts'
import * as ai from './ai/commands.ts'
import * as chat from './ai/chat.ts'
import * as explain from './ai/explain.ts'
import * as analyses from './ai/analyses.ts'
import * as generators from './ai/generators.ts'
import { exportRun, statsExport } from './export/commands.ts'
import {
  libraryDetach,
  libraryExport,
  libraryImport,
  libraryVersionList,
  libraryVersionRestore,
} from './library/commands.ts'
import { libraryDeletedPurge } from './library/deleted.ts'
import { appRedo, appUndo } from './app/commands.ts'
import { appHistoryList } from './app/queries.ts'
import { commandList } from './command/queries.ts'
import * as nav from './nav/commands.ts'
import { uiHomeDeckSortSet } from './ui/commands.ts'
import {
  uiNewCardOpen,
  uiNewDeckOpen,
  uiNewTopicOpen,
  uiPendingChangesOpen,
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
  uiSidePanelResize,
  uiSidebarSet,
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
  uiExportOpen,
  uiSearchOpen,
  uiSearchClose,
  uiSearchQuerySet,
  uiSearchFilterSet,
  uiSearchResultOpen,
  uiSearchAskAi,
  uiPaletteOpen,
  uiPaletteClose,
  uiPaletteAskAi,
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
import { proposalImpactGet } from './proposal/impact.ts'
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
import { onboardingComplete, onboardingSkip, onboardingStateGet } from './onboarding/commands.ts'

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
  nav.navNoteTypeOpen,
  nav.navBrowseOpen,
  nav.navStatsOpen,
  nav.navMoreOpen,
  nav.navAiLogOpen,
  nav.navAiOpen,
  nav.navSettingsOpen,
  nav.navBack,
  uiHomeDeckSortSet,
  uiNewCardOpen,
  uiNewDeckOpen,
  uiNewTopicOpen,
  uiPendingChangesOpen,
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
  uiSidePanelResize,
  uiSidebarSet,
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
  uiExportOpen,
  uiSearchOpen,
  uiSearchClose,
  uiSearchQuerySet,
  uiSearchFilterSet,
  uiSearchResultOpen,
  uiSearchAskAi,
  uiPaletteOpen,
  uiPaletteClose,
  uiPaletteAskAi,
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
  noteTypes.noteTypeUnusedDelete,
  noteTypes.noteTypeFieldAdd,
  noteTypes.noteTypeFieldRename,
  noteTypes.noteTypeFieldMove,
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
  cards.cardUnbury,
  cards.cardFlag,
  cards.cardForget,
  cards.cardDueDateSet,
  cards.cardReposition,
  cards.cardDeckSet,
  cards.cardUpdate,
  decks.deckCreate,
  decks.deckRename,
  decks.deckColorSet,
  decks.deckMove,
  decks.deckDelete,
  decks.deckPurge,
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
  topics.topicUnusedDelete,
  topics.topicSummaryUpdate,
  topics.topicPin,
  topics.topicUnpin,
  review.reviewStart,
  review.reviewReveal,
  review.reviewAnswerHide,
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
  proposals.proposalWithdraw,
  proposals.proposalItemWithdraw,
  sync.syncRun,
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
  connectionRemove,
  ai.aiProviderConnect,
  ai.aiProviderDisconnect,
  ai.aiProviderTest,
  ai.aiLogExport,
  chat.aiChatNew,
  chat.aiChatSend,
  chat.aiChatContinue,
  chat.aiChatStop,
  chat.aiChatRename,
  chat.aiChatDelete,
  chat.aiChatSearchSet,
  chat.aiChatSync,
  chat.aiContextAdd,
  chat.aiContextRemove,
  explain.aiCardExplain,
  explain.aiExplanationFollowUp,
  explain.aiCardPropose,
  explain.aiSelectionExplain,
  explain.aiCardFix,
  generators.aiDeckDraft,
  generators.aiTopicMaterialDraft,
  generators.aiCardDraftFromHighlights,
  generators.aiCardEdit,
  analyses.aiSessionAnalyze,
  analyses.aiTopicAnalyze,
  analyses.aiStatsExplain,
  analyses.aiTagsCleanup,
  explain.aiChatKeep,
  exportRun,
  statsExport,
  libraryExport,
  libraryImport,
  libraryDetach,
  libraryVersionRestore,
  libraryDeletedPurge,
] as const

/**
 * The writing commands the AI and MCP run at once: they act on the caller's own proposals, never
 * on the library (withdrawing one the user no longer wants, rather than leaving it to be rejected).
 */
const AI_OWN_PROPOSALS: ReadonlySet<string> = new Set([
  'proposal.withdraw',
  'proposal.item.withdraw',
])

/**
 * AI changes to data are always proposals: a writing command open to the AI and MCP is `propose`,
 * settings included (nothing they change applies before the user accepts it), but for those on
 * their own proposals. One that needs the user's confirmation is never `run`: applying its
 * proposal is the confirmation.
 */
function assertAiAccess(command: AnyCommand): AnyCommand {
  const { id } = command
  if (command.confirm && command.ai === 'run') {
    throw new Error(`${id} needs the user's confirmation, so the AI may only propose it`)
  }
  if (command.writes && command.ai === 'run' && !AI_OWN_PROPOSALS.has(id)) {
    throw new Error(`${id} changes data, so the AI may only propose it`)
  }
  return command
}

/** Every registered command. */
export const commands: readonly AnyCommand[] = [...definedCommands, ...settingsCommands].map(
  assertAiAccess,
)

/** Every registered query. */
const definedQueries = [
  appHistoryList,
  onboardingStateGet,
  commandList,
  deviceList,
  connectionList,
  accountGet,
  ai.aiProviderList,
  ai.aiModelList,
  ai.aiRequestList,
  ai.aiRequestGroupList,
  ai.aiUsageGet,
  chat.aiChatList,
  chat.aiChatGet,
  chat.aiChatAnswerGet,
  settingsGet,
  presets.presetList,
  presets.presetGet,
  noteTypes.noteTypeList,
  noteTypes.noteTypeGet,
  noteTypes.noteTypeCardList,
  contentQueries.cardGet,
  contentQueries.cardSearch,
  contentQueries.cardCount,
  contentQueries.cardGroupsCount,
  contentQueries.deckList,
  contentQueries.deckGet,
  contentQueries.topicTreeGet,
  contentQueries.topicList,
  contentQueries.topicCount,
  contentQueries.topicGet,
  contentQueries.searchResultsGet,
  contentQueries.cardFaceGet,
  contentQueries.cardList,
  contentQueries.entityNamesGet,
  contentQueries.topicPathsList,
  contentQueries.topicUnusedList,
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
  reviewQueries.reviewTodayGet,
  reviewQueries.cardTimelineGet,
  stats.statsSummaryGet,
  stats.statsHeatmapGet,
  stats.statsRetentionGet,
  stats.statsRetentionRecentGet,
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
  proposalImpactGet,
  sync.syncStatusGet,
  libraryVersionList,
  importQueries.importInspect,
  importQueries.importGet,
  importQueries.importList,
] as const
export const queries: readonly AnyQuery[] = definedQueries

/**
 * A command's or query's params and result. A query that pages (paging.ts) has two results: its
 * whole list (`result`, without paging params) and a page (`page`, with a limit or a cursor).
 */
type EntryOf<C> =
  C extends CommandDefinition<string, infer S, infer R, infer _P>
    ? { params: ParamsIn<S>; result: R; page: never }
    : C extends QueryDefinition<string, infer S, infer R>
      ? { params: ParamsIn<S>; result: Exclude<R, Paged>; page: Extract<R, Paged> }
      : never

/** Command id → params and result, checked at compile time by `bus.execute`. */
export type CommandMap = {
  [C in (typeof definedCommands)[number] as C['id']]: EntryOf<C>
} & SettingsCommandMap
export type CommandId = keyof CommandMap

/** Query id → params and result, checked at compile time by `bus.query`. */
export type QueryMap = { [Q in (typeof definedQueries)[number] as Q['id']]: EntryOf<Q> }
export type QueryId = keyof QueryMap
/** The queries that read a page at a time when asked (paging.ts). */
export type PagedQueryId = {
  [K in QueryId]: [QueryMap[K]['page']] extends [never] ? never : K
}[QueryId]
