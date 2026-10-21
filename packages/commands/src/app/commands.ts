import { z } from 'zod'
import { CommandError } from '../errors.ts'
import { defineCommand } from '../define.ts'

export const appUndo = defineCommand({
  id: 'app.undo',
  effects: ['undo'],
  title: 'Undo',
  schema: z
    .object({
      /**
       * Only a step made in this interface (`review:<sessionId>`): Review's Undo takes back the
       * session's grades and actions, never a change made elsewhere before.
       */
      scope: z.string().min(1).max(200).optional(),
      /**
       * Only this step, however long ago it was made (Settings → History). Without it, a step
       * more than 10 minutes old isn't undone: the result says what it is (`old`).
       */
      runId: z.string().min(1).max(200).optional(),
    })
    .optional(),
  writes: false,
  ai: 'never',
  keys: 'Mod+Z',
  isEnabled: (ctx) => ctx.history.canUndo(),
  async execute(params, ctx) {
    const outcome = await ctx.history.undo(ctx, params ?? {})
    if (!outcome) throw new CommandError('unavailable', 'Nothing to undo')
    // Which command it took back, left or dropped: the interface says so ("Undone: Move cards").
    return outcome
  },
})

export const appRedo = defineCommand({
  id: 'app.redo',
  effects: ['redo'],
  title: 'Redo',
  writes: false,
  ai: 'never',
  keys: 'Mod+Shift+Z',
  isEnabled: (ctx) => ctx.history.canRedo(),
  async execute(_params, ctx) {
    const outcome = await ctx.history.redo(ctx)
    if (!outcome) throw new CommandError('unavailable', 'Nothing to redo')
    return outcome
  },
})
