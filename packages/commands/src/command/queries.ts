import type { JsonValue } from '@keiko/core'
import { z } from 'zod'
import {
  defineQuery,
  type AiAccess,
  type AnyCommand,
  type CommandGroup,
  type PickerKind,
  type RunEffect,
  type SettingInfo,
} from '../define.ts'
import { effectiveShortcuts } from '../shortcut/commands.ts'
import { isExternal } from '../actors.ts'

export interface CommandListItem {
  id: string
  title: string
  writes: boolean
  /** It needs the user's confirmation (destructive). */
  confirm?: true
  ai: AiAccess
  /** Long-running: it reports progress and can be cancelled. */
  long?: true
  location?: string
  keys?: string
  keysScope?: string
  /** Its shortcut is this device's own, not its default. */
  customKeys?: true
  /** Whether it runs without params (`none`, `optional`) or needs some (`required`). */
  params: 'none' | 'optional' | 'required'
  value?: JsonValue
  options?: readonly JsonValue[]
  /** A number setting's bounds. */
  range?: { min: number; max: number }
  /** The setting it sets (with `meta`). */
  setting?: SettingInfo
  /** What a run of it leaves the device to do, when that doesn't depend on its params (`meta`). */
  effects?: readonly RunEffect[]
  /** How the palette offers it (`meta`). */
  palette?: {
    group: CommandGroup
    /** It runs from the palette as a row of its own (a setting: picked or typed there). */
    listed: boolean
    /** It acts on one item, picked first (with `<kind>Id`). */
    picks?: PickerKind
    /** Only with an account. */
    account?: true
  }
}

/** A command's palette heading when it doesn't name one: its namespace's. */
function groupOf(command: AnyCommand): CommandGroup {
  if (command.palette?.group) return command.palette.group
  const [namespace] = command.id.split('.')
  if (namespace === 'nav') return 'navigate'
  if (namespace === 'settings' || namespace === 'review') return namespace
  if (['sync', 'account', 'device', 'connection'].includes(namespace!)) return 'sync'
  return 'app'
}

/**
 * Whether the palette lists it as a row of its own: it runs without params and asks no
 * confirmation, or it's a setting picked from options or typed as one value (not one made of
 * several fields, the reminders' switch and time). `ui.*` commands act on one screen's state:
 * only those that say so.
 */
function listedOf(command: AnyCommand, item: CommandListItem): boolean {
  const listed = command.palette?.listed ?? !command.id.startsWith('ui.')
  if (!listed) return false
  if (command.setting) {
    const { value } = item
    const composite = value !== null && typeof value === 'object' && !Array.isArray(value)
    return item.options !== undefined || !composite
  }
  return item.params !== 'required' && !item.confirm
}

/** Commands for the ⌘P palette and AI/MCP tool discovery. */
export const commandList = defineQuery({
  id: 'command.list',
  title: 'Commands',
  schema: z.object({
    query: z.string().optional(),
    actor: z.enum(['user', 'shortcut', 'palette', 'ai', 'mcp']).optional(),
    /** With what the interfaces need of each: its setting, its effects, how the palette offers it. */
    meta: z.boolean().optional(),
  }),
  async run({ query, actor, meta }, ctx): Promise<CommandListItem[]> {
    // `actor` lets the user see what an assistant would; an assistant only ever sees its own list.
    const viewer = isExternal(ctx.actor) ? ctx.actor : (actor ?? ctx.actor)
    const needle = query?.trim().toLowerCase()
    const bindings = await effectiveShortcuts(ctx.store, ctx.commands)
    const custom = new Set((await ctx.store.all('shortcuts')).map((row) => row.id))
    const items: CommandListItem[] = []
    for (const command of ctx.commands) {
      if (isExternal(viewer) && command.ai === 'never') continue
      if (needle && !`${command.title} ${command.id}`.toLowerCase().includes(needle)) continue
      const keys = bindings.get(command.id)
      const item: CommandListItem = {
        id: command.id,
        title: command.title,
        writes: command.writes,
        ...(command.confirm ? { confirm: true as const } : {}),
        ai: command.ai,
        ...(command.long ? { long: true as const } : {}),
        params: !command.schema
          ? 'none'
          : command.schema.safeParse(undefined).success
            ? 'optional'
            : 'required',
        ...(command.location ? { location: command.location } : {}),
        ...(keys ? { keys, keysScope: command.keysScope ?? 'global' } : {}),
        ...(custom.has(command.id) ? { customKeys: true as const } : {}),
        ...(command.value ? { value: await command.value(ctx) } : {}),
        ...(command.options ? { options: command.options } : {}),
        ...(command.range ? { range: { ...command.range } } : {}),
      }
      if (!meta) {
        items.push(item)
        continue
      }
      items.push({
        ...item,
        ...(command.setting ? { setting: { ...command.setting } } : {}),
        ...(Array.isArray(command.effects) ? { effects: [...command.effects] } : {}),
        palette: {
          group: groupOf(command),
          listed: listedOf(command, item),
          ...(command.palette?.picks ? { picks: command.palette.picks } : {}),
          ...(command.palette?.account ? { account: true as const } : {}),
        },
      })
    }
    return items
  },
  // What the palette needs isn't the AI's to read.
  forAi: (items) => items.map(({ palette: _p, setting: _s, effects: _e, ...item }) => item),
})
