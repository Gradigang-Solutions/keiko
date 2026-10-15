import type { ReadTables } from '@keiko/core'
import { z } from 'zod'
import { CommandError } from '../errors.ts'
import { defineCommand, type CommandInfo, type KeysScope } from '../define.ts'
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

const scopeOf = (command: CommandInfo | undefined): KeysScope => command?.keysScope ?? 'global'

/** Two bindings clash when they can fire on the same screen. */
function scopesOverlap(a: KeysScope, b: KeysScope): boolean {
  return a === b || a === 'global' || b === 'global'
}

/** Refuses `keys` for `commandId` when another command already fires on them on the same screen. */
function assertFree(
  bindings: Map<string, string>,
  commands: ReadonlyMap<string, CommandInfo>,
  commandId: string,
  keys: string,
) {
  const scope = scopeOf(commands.get(commandId))
  for (const [otherId, otherKeys] of bindings) {
    if (otherId === commandId || otherKeys !== keys) continue
    if (scopesOverlap(scope, scopeOf(commands.get(otherId)))) {
      throw new CommandError('failed', `${keys} is already used by ${otherId}`, [], {
        conflictWith: otherId,
      })
    }
  }
}

export const shortcutUpdate = defineCommand({
  id: 'shortcut.update',
  title: 'Change shortcut',
  schema: z.object({
    commandId: z.string().min(1),
    keys: z.string().refine((keys) => normalizeKeys(keys) !== null, 'Not a valid key combination'),
  }),
  // This device's: keyboards differ between devices (storage.md §10).
  flags: ['L', 'U', 'H'],
  location: 'Settings › Keyboard shortcuts',
  async execute({ commandId, keys }, ctx) {
    if (!ctx.commands.has(commandId)) {
      throw new CommandError('notFound', `No command ${commandId} to bind`)
    }
    const normalized = normalizeKeys(keys)!
    const bindings = await effectiveShortcuts(ctx.store, ctx.commands.values())
    assertFree(bindings, ctx.commands, commandId, normalized)
    if (bindings.get(commandId) === normalized) return
    const previous = (await ctx.store.get('shortcuts', commandId))?.keys ?? null
    await ctx.store.emit('ShortcutChanged', commandId, { commandId, keys: normalized, previous })
  },
  undo: async (_params, _result, ctx, run) => revertEvents(ctx, run),
})

export const shortcutReset = defineCommand({
  id: 'shortcut.reset',
  title: 'Reset shortcut(s)',
  schema: z.object({ commandId: z.string().min(1).optional() }),
  // This device's: keyboards differ between devices (storage.md §10).
  flags: ['L', 'U', 'H'],
  location: 'Settings › Keyboard shortcuts',
  async execute({ commandId }, ctx) {
    // Resetting all can't clash (defaults never do); one default may meet a custom binding.
    const defaultKeys = commandId ? ctx.commands.get(commandId)?.keys : undefined
    const custom = commandId ? await ctx.store.get('shortcuts', commandId) : undefined
    if (commandId && defaultKeys && custom) {
      const bindings = await effectiveShortcuts(ctx.store, ctx.commands.values())
      assertFree(bindings, ctx.commands, commandId, normalizeKeys(defaultKeys) ?? defaultKeys)
    }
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
