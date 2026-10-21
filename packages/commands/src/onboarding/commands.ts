import { liveDecks } from '../content/lookup.ts'
import { defineCommand, defineQuery } from '../define.ts'

/**
 * The first-run step (13 · O2), on this device: finished (a way to start chosen) or skipped, it
 * doesn't show again. Recorded as the device-only `general.onboarded` setting.
 */
const done = (id: 'onboarding.complete' | 'onboarding.skip', title: string) =>
  defineCommand({
    id,
    title,
    writes: true,
    undo: false,
    ai: 'never',
    // Steps of the first-run flow, not something to run from the palette.
    palette: { listed: false },
    async execute(_params, ctx) {
      await ctx.execute('settings.general.onboarded.set', { value: true })
    },
  })

export const onboardingComplete = done('onboarding.complete', 'Finish setup')
export const onboardingSkip = done('onboarding.skip', 'Skip for now')

/**
 * What the library says about the first-run step: whether it's set up (the step finished or
 * skipped on this device, or the library holds something: a deck or an import), and what the
 * interface weighs for a library an account owns that never synced (signed in, auto sync, ever
 * synced). What the server holds and the sign-in being looked up are the interface's to add.
 */
export const onboardingStateGet = defineQuery({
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
