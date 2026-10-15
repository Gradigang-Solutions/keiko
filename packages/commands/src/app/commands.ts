import { CommandError } from '../errors.ts'
import { defineCommand } from '../define.ts'

export const appUndo = defineCommand({
  id: 'app.undo',
  title: 'Undo',
  flags: ['L', 'H'],
  keys: 'Mod+Z',
  writes: 'none',
  isEnabled: (ctx) => ctx.history.canUndo(),
  async execute(_params, ctx) {
    const undoneId = await ctx.history.undo(ctx)
    if (!undoneId) throw new CommandError('unavailable', 'Nothing to undo')
    return { undoneId }
  },
})

export const appRedo = defineCommand({
  id: 'app.redo',
  title: 'Redo',
  flags: ['L', 'H'],
  keys: 'Mod+Shift+Z',
  writes: 'none',
  isEnabled: (ctx) => ctx.history.canRedo(),
  async execute(_params, ctx) {
    const redoneId = await ctx.history.redo(ctx)
    if (!redoneId) throw new CommandError('unavailable', 'Nothing to redo')
    return { redoneId }
  },
})
