import { z } from 'zod'
import { CommandError } from '../errors.ts'
import { defineCommand } from '../define.ts'

export const appUndo = defineCommand({
  id: 'app.undo',
  title: 'Undo',
  schema: z
    .object({
      /**
       * Only a step made in this interface (`review:<sessionId>`): Review's Undo takes back the
       * session's grades and actions, never a change made elsewhere before.
       */
      scope: z.string().min(1).max(200).optional(),
    })
    .optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+Z',
  isEnabled: (ctx) => ctx.history.canUndo(),
  async execute(params, ctx) {
    const undone = await ctx.history.undo(ctx, params?.scope)
    if (!undone) throw new CommandError('unavailable', 'Nothing to undo')
    // Which command it took back: the interface says so ("Undone: Move cards").
    return { undoneId: undone.runId, commandId: undone.commandId }
  },
})

export const appRedo = defineCommand({
  id: 'app.redo',
  title: 'Redo',
  writes: false,
  ai: 'never',
  keys: 'Mod+Shift+Z',
  isEnabled: (ctx) => ctx.history.canRedo(),
  async execute(_params, ctx) {
    const redone = await ctx.history.redo(ctx)
    if (!redone) throw new CommandError('unavailable', 'Nothing to redo')
    return { redoneId: redone.runId, commandId: redone.commandId }
  },
})
