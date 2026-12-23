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
  confirm?: true
  ai: AiAccess
  long?: true
  location?: string
  keys?: string
  keysScope?: string
  customKeys?: true
  params: 'none' | 'optional' | 'required'
  value?: JsonValue
  options?: readonly JsonValue[]
  range?: { min: number; max: number }
  setting?: SettingInfo
  effects?: readonly RunEffect[]
  background?: true
  palette?: {
    group: CommandGroup
    listed: boolean
    picks?: PickerKind
    account?: true
    admin?: true
  }
}

function groupOf(command: AnyCommand): CommandGroup {
  if (command.palette?.group) return command.palette.group
  const [namespace] = command.id.split('.')
  if (namespace === 'nav') return 'navigate'
  if (namespace === 'settings' || namespace === 'review') return namespace
  if (['sync', 'account', 'device', 'connection'].includes(namespace!)) return 'sync'
  return 'app'
}

/** Settings made of several fields (the reminders' switch and time) aren't listed. */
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

const commandList = defineQuery({
  id: 'command.list',
  title: 'Commands',
  schema: z.object({
    query: z.string().optional(),
    actor: z.enum(['user', 'shortcut', 'palette', 'ai', 'mcp']).optional(),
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
        ...(command.background ? { background: true as const } : {}),
        palette: {
          group: groupOf(command),
          listed: listedOf(command, item),
          ...(command.palette?.picks ? { picks: command.palette.picks } : {}),
          ...(command.palette?.account ? { account: true as const } : {}),
          ...(command.palette?.admin ? { admin: true as const } : {}),
        },
      })
    }
    return items
  },
  // What the palette needs isn't the AI's to read.
  forAi: (items) => items.map(({ palette: _p, setting: _s, effects: _e, ...item }) => item),
})

export const queries = [commandList] as const
