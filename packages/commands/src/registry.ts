import * as account from './account/commands.ts'
import * as admin from './admin/commands.ts'
import * as aiAnalyses from './ai/analyses.ts'
import * as aiChat from './ai/chat.ts'
import * as ai from './ai/commands.ts'
import * as aiExplain from './ai/explain.ts'
import * as aiGenerators from './ai/generators.ts'
import * as app from './app/commands.ts'
import * as appQueries from './app/queries.ts'
import * as commandQueries from './command/queries.ts'
import * as cardQueries from './content/cardQueries.ts'
import * as cardPreview from './content/preview.ts'
import * as cards from './content/cards.ts'
import * as deckQueries from './content/deckQueries.ts'
import * as noteBatch from './content/batch.ts'
import * as decks from './content/decks.ts'
import * as material from './content/material.ts'
import * as materialQueries from './content/materialQueries.ts'
import * as media from './content/media.ts'
import * as notes from './content/notes.ts'
import * as noteTypes from './content/noteTypes.ts'
import * as presets from './content/presets.ts'
import * as searchQueries from './content/searchQueries.ts'
import * as topicQueries from './content/topicQueries.ts'
import * as topics from './content/topics.ts'
import type {
  AnyCommand,
  AnyQuery,
  CommandDefinition,
  ParamsIn,
  QueryDefinition,
} from './define.ts'
import * as exportCommands from './export/commands.ts'
import * as importCommands from './import/commands.ts'
import * as importQueries from './import/queries.ts'
import * as library from './library/commands.ts'
import * as libraryCompact from './library/compact.ts'
import * as libraryDeleted from './library/deleted.ts'
import * as nav from './nav/commands.ts'
import * as onboarding from './onboarding/commands.ts'
import type { Paged } from './paging.ts'
import * as proposals from './proposal/commands.ts'
import * as proposalImpact from './proposal/impact.ts'
import * as review from './review/commands.ts'
import * as reviewQueries from './review/queries.ts'
import * as settings from './settings/commands.ts'
import * as settingsQueries from './settings/queries.ts'
import * as shortcut from './shortcut/commands.ts'
import * as statsCards from './stats/cardQueries.ts'
import * as statsLayout from './stats/commands.ts'
import * as stats from './stats/queries.ts'
import * as sync from './sync/commands.ts'
import * as uiActions from './ui/actions.ts'

// The order is the palette's and the shortcut list's within a group, and the AI's and MCP's tools'.
const definedCommands = [
  ...app.commands,
  ...nav.commands,
  ...uiActions.commands,
  ...onboarding.commands,
  ...shortcut.commands,
  ...noteTypes.commands,
  ...notes.commands,
  ...noteBatch.commands,
  ...cards.commands,
  ...decks.commands,
  ...presets.commands,
  ...topics.commands,
  ...review.commands,
  ...statsLayout.commands,
  ...media.commands,
  ...material.commands,
  ...proposals.commands,
  ...sync.commands,
  ...importCommands.commands,
  ...account.commands,
  ...admin.commands,
  ...ai.commands,
  ...aiChat.commands,
  ...aiExplain.commands,
  ...aiGenerators.commands,
  ...aiAnalyses.commands,
  ...exportCommands.commands,
  ...library.commands,
  ...libraryCompact.commands,
  ...libraryDeleted.commands,
] as const

/** Writing commands the AI and MCP run at once: they act on the caller's own proposals only. */
const AI_OWN_PROPOSALS: ReadonlySet<string> = new Set([
  'proposal.withdraw',
  'proposal.item.withdraw',
])

/**
 * A writing command open to the AI and MCP is `propose`, settings included, but for those on their
 * own proposals. One that needs confirmation is never `run`: applying its proposal confirms it.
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

export const commands: readonly AnyCommand[] = [...definedCommands, ...settings.commands].map(
  assertAiAccess,
)

const definedQueries = [
  ...appQueries.queries,
  ...onboarding.queries,
  ...commandQueries.queries,
  ...account.queries,
  ...admin.queries,
  ...ai.queries,
  ...aiChat.queries,
  ...settingsQueries.queries,
  ...presets.queries,
  ...noteTypes.queries,
  ...cardQueries.queries,
  ...cardPreview.queries,
  ...deckQueries.queries,
  ...topicQueries.queries,
  ...searchQueries.queries,
  ...reviewQueries.queries,
  ...stats.queries,
  ...statsCards.queries,
  ...materialQueries.queries,
  ...proposals.queries,
  ...proposalImpact.queries,
  ...sync.queries,
  ...library.queries,
  ...importQueries.queries,
] as const
export const queries: readonly AnyQuery[] = definedQueries

/** A paged query has two results: its whole list (`result`) and a page (`page`). */
type EntryOf<C> =
  C extends CommandDefinition<string, infer S, infer R, infer _P>
    ? { params: ParamsIn<S>; result: R; page: never }
    : C extends QueryDefinition<string, infer S, infer R>
      ? { params: ParamsIn<S>; result: Exclude<R, Paged>; page: Extract<R, Paged> }
      : never

export type CommandMap = {
  [C in (typeof definedCommands)[number] as C['id']]: EntryOf<C>
} & settings.SettingsCommandMap
export type CommandId = keyof CommandMap

export type QueryMap = { [Q in (typeof definedQueries)[number] as Q['id']]: EntryOf<Q> }
export type QueryId = keyof QueryMap
export type PagedQueryId = {
  [K in QueryId]: [QueryMap[K]['page']] extends [never] ? never : K
}[QueryId]
