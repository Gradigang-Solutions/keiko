import { defineQuery } from '../define.ts'

const appHistoryList = defineQuery({
  id: 'app.history.list',
  sources: ['history'],
  title: 'Undo history',
  ai: 'never',
  async run(_params, ctx) {
    return ctx.history.steps()
  },
})

const appVersionGet = defineQuery({
  id: 'app.version.get',
  title: 'Keiko’s version',
  ai: 'run',
  run: async (_params, ctx) => ctx.services.versions?.() ?? { app: null, server: null },
})

export const queries = [appHistoryList, appVersionGet] as const
