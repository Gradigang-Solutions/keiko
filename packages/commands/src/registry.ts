import { appRedo, appUndo } from './app/commands.ts'
import { commandList } from './command/queries.ts'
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

/** Commands defined one by one. Add new ones here; the typed map below follows. */
const definedCommands = [appUndo, appRedo, shortcutUpdate, shortcutReset] as const

/** Every registered command. */
export const commands: readonly AnyCommand[] = [...definedCommands, ...settingsCommands]

/** Every registered query. */
const definedQueries = [commandList, settingsGet] as const
export const queries: readonly AnyQuery[] = definedQueries

type EntryOf<C> =
  C extends CommandDefinition<string, infer S, infer R>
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
