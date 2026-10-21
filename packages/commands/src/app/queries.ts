import { defineQuery } from '../define.ts'

/**
 * This device's undo history (Settings → History): the steps Undo takes back, the latest first,
 * and those Redo does again, each with when it was made and the rows it changed.
 */
export const appHistoryList = defineQuery({
  id: 'app.history.list',
  sources: ['history'],
  title: 'Undo history',
  ai: 'never',
  async run(_params, ctx) {
    return ctx.history.steps()
  },
})
