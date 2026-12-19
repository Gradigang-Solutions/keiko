import { defineCommand } from '../define.ts'
import { closedAlready, closing } from '../proposal/commands.ts'

const libraryCompact = defineCommand({
  id: 'library.compact',
  effects: ['syncAfter'],
  title: 'Compact the library',
  writes: true,
  undo: false,
  confirm: true,
  ai: 'never',
  async execute(_params, ctx) {
    let proposals = 0
    for (const proposal of await ctx.store.all('proposals')) {
      if (proposal.status === 'pending' || closedAlready(proposal)) continue
      await ctx.store.put('proposals', closing(proposal))
      proposals++
    }
    return { proposals }
  },
})

export const commands = [libraryCompact] as const
