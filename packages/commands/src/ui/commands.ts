import { z } from 'zod'
import { deckSorts, defineCommand } from '../define.ts'
import { CommandError } from '../errors.ts'

const uiHomeDeckSortSet = defineCommand({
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

export const commands = [uiHomeDeckSortSet] as const
