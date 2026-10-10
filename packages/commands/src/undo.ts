import type { KeikoEvent } from '@keiko/core'
import type { CommandContext, RunEvents } from './define.ts'

/**
 * Appends the compensating event for each event of a run, newest first. Works for events that
 * carry their `previous` value; history is never rewritten.
 */
export async function revertEvents(ctx: CommandContext, run: RunEvents): Promise<void> {
  for (const event of run.events.toReversed()) await revert(ctx, event)
}

async function revert(ctx: CommandContext, event: KeikoEvent): Promise<void> {
  switch (event.type) {
    case 'SettingChanged': {
      const { key, value, previous } = event.data
      return ctx.store.emit('SettingChanged', key, { key, value: previous, previous: value })
    }
    case 'ShortcutChanged': {
      const { commandId, keys, previous } = event.data
      return ctx.store.emit('ShortcutChanged', commandId, {
        commandId,
        keys: previous,
        previous: keys,
      })
    }
  }
}
