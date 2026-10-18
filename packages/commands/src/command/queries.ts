import type { JsonValue } from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type AiAccess } from '../define.ts'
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
}

/** Commands for the ⌘P palette and AI/MCP tool discovery. */
export const commandList = defineQuery({
  id: 'command.list',
  title: 'Commands',
  ai: 'never',
  schema: z.object({
    query: z.string().optional(),
    actor: z.enum(['user', 'shortcut', 'palette', 'ai', 'mcp']).optional(),
  }),
  async run({ query, actor }, ctx): Promise<CommandListItem[]> {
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
      items.push({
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
      })
    }
    return items
  },
})
