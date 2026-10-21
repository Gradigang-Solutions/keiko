import { defineQuery } from '../define.ts'

export const appHistoryList = defineQuery({
  id: 'app.history.list',
  sources: ['history'],
  title: 'Undo history',
  ai: 'never',
  async run(_params, ctx) {
    return ctx.history.steps()
  },
})
