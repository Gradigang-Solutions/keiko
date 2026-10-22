import { z } from 'zod'
import { CommandError } from '../errors.ts'
import { defineCommand } from '../define.ts'

const appUndo = defineCommand({
  id: 'app.undo',
  effects: ['undo'],
  title: 'Undo',
  schema: z
    .object({
      scope: z.string().min(1).max(200).optional(),
      /** Without it, a step more than 10 minutes old isn't undone (`old`). */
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
    return outcome
  },
})

const appRedo = defineCommand({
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

export const commands = [appUndo, appRedo] as const
