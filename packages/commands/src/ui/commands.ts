import { defineCommand } from '../define.ts'
import { CommandError } from '../errors.ts'

export const uiSyncSummaryOpen = defineCommand({
  id: 'ui.syncSummary.open',
  title: 'View synced changes',
  flags: ['L', 'H'],
  writes: 'none',
  async execute(_params, ctx) {
    if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
    ctx.services.ui.open('syncSummary')
  },
})
