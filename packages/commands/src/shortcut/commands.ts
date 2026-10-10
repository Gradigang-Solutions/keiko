import type { ReadTables } from '@keiko/core'
import { z } from 'zod'
import { CommandError } from '../errors.ts'
import { defineCommand, type CommandInfo } from '../define.ts'
import { revertEvents } from '../undo.ts'
import { normalizeKeys } from './keys.ts'

/** Effective binding of every command: its custom shortcut, else its default. */
export async function effectiveShortcuts(
  store: ReadTables,
  commands: Iterable<CommandInfo>,
): Promise<Map<string, string>> {
  const custom = new Map((await store.all('shortcuts')).map((row) => [row.id, row.keys]))
  const bindings = new Map<string, string>()
  for (const command of commands) {
    const keys = custom.get(command.id) ?? command.keys
    if (keys) bindings.set(command.id, normalizeKeys(keys) ?? keys)
  }
  return bindings
}

export const shortcutUpdate = defineCommand({
  id: 'shortcut.update',
  title: 'Change shortcut',
  schema: z.object({
    commandId: z.string().min(1),
    keys: z.string().refine((keys) => normalizeKeys(keys) !== null, 'Not a valid key combination'),
  }),
  flags: ['S', 'U', 'H'],
  location: 'Settings › Keyboard shortcuts',
  async execute({ commandId, keys }, ctx): Promise<{ conflictWith?: string }> {
    if (!ctx.commands.has(commandId)) {
      throw new CommandError('failed', `No command ${commandId} to bind`)
    }
    const normalized = normalizeKeys(keys)!
    const bindings = await effectiveShortcuts(ctx.store, ctx.commands.values())
    for (const [otherId, otherKeys] of bindings) {
      if (otherId !== commandId && otherKeys === normalized) return { conflictWith: otherId }
    }
    if (bindings.get(commandId) === normalized) return {}
    const previous = (await ctx.store.get('shortcuts', commandId))?.keys ?? null
    await ctx.store.emit('ShortcutChanged', commandId, { commandId, keys: normalized, previous })
    return {}
  },
  undo: async (_params, _result, ctx, run) => revertEvents(ctx, run),
})

export const shortcutReset = defineCommand({
  id: 'shortcut.reset',
  title: 'Reset shortcut(s)',
  schema: z.object({ commandId: z.string().min(1).optional() }),
  flags: ['S', 'U', 'H'],
  location: 'Settings › Keyboard shortcuts',
  async execute({ commandId }, ctx) {
    for (const row of await ctx.store.all('shortcuts')) {
      if (commandId && row.id !== commandId) continue
      await ctx.store.emit('ShortcutChanged', row.id, {
        commandId: row.id,
        keys: null,
        previous: row.keys,
      })
    }
  },
  undo: async (_params, _result, ctx, run) => revertEvents(ctx, run),
})
