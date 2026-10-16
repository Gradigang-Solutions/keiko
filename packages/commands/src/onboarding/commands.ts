import { defineCommand } from '../define.ts'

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
    async execute(_params, ctx) {
      await ctx.execute('settings.general.onboarded.set', { value: true })
    },
  })

export const onboardingComplete = done('onboarding.complete', 'Finish setup')
export const onboardingSkip = done('onboarding.skip', 'Skip for now')
