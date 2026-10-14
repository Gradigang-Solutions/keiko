import { defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'

/** What the user's files take on the server, and what they may take (Settings' storage bar). */
export const storageUsageGet = defineQuery({
  id: 'storage.usage.get',
  title: 'Storage used',
  flags: ['H'],
  async run(_params, ctx) {
    const storage = ctx.services.storage
    if (!storage) throw new CommandError('failed', 'Sign in to an account first')
    try {
      return await storage.usage()
    } catch (error) {
      if (error instanceof Error && error.name === 'FileError')
        throw new CommandError('failed', error.message)
      throw error
    }
  },
})
