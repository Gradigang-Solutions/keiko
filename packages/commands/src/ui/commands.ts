import { z } from 'zod'
import { deckSorts, defineCommand } from '../define.ts'
import { CommandError } from '../errors.ts'

export const uiSyncSummaryOpen = defineCommand({
  id: 'ui.syncSummary.open',
  title: 'View synced changes',
  writes: false,
  ai: 'never',
  async execute(_params, ctx) {
    if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to show')
    ctx.services.ui.open('syncSummary')
  },
})

export const uiHomeDeckSortSet = defineCommand({
  id: 'ui.home.deckSort.set',
  title: 'Sort decks',
  schema: z.object({ sort: z.enum(deckSorts) }),
  writes: false,
  ai: 'never',
  async execute({ sort }, ctx) {
    if (!ctx.services.ui) throw new CommandError('unavailable', 'There is no screen to sort')
    ctx.services.ui.setView('home.deckSort', sort)
  },
})
