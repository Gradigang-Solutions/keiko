import { liveDecks } from '../content/lookup.ts'
import { defineCommand, defineQuery } from '../define.ts'

/** Recorded as the device-only `general.onboarded` setting. */
const done = (id: 'onboarding.complete' | 'onboarding.skip', title: string) =>
  defineCommand({
    id,
    title,
    writes: true,
    undo: false,
    ai: 'never',
    palette: { listed: false },
    async execute(_params, ctx) {
      await ctx.execute('settings.general.onboarded.set', { value: true })
    },
  })

const onboardingComplete = done('onboarding.complete', 'Finish setup')
const onboardingSkip = done('onboarding.skip', 'Skip for now')

/** What the server holds and the sign-in being looked up are the interface's to add. */
const onboardingStateGet = defineQuery({
  id: 'onboarding.state.get',
  title: 'Setup state',
  ai: 'never',
  async run(_params, ctx) {
    const onboarded = (await ctx.settings.get('general.onboarded')) === true
    const empty =
      (await liveDecks(ctx.store)).length === 0 && (await ctx.store.all('imports')).length === 0
    const account = await ctx.store.get('account', 'device')
    return {
      setUp: onboarded || !empty,
      signedIn: Boolean(account?.userId),
      autoSync: (await ctx.settings.get('sync.auto')) !== false,
      everSynced: ctx.services.sync
        ? (await ctx.services.sync.status()).lastSyncedAt !== null
        : false,
    }
  },
})

export const commands = [onboardingComplete, onboardingSkip] as const

export const queries = [onboardingStateGet] as const
