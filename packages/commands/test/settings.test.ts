import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { formatHlc, interfaceLanguages, type JsonValue } from '@keiko/core'
import { darkThemeIds, lightThemeIds, themeIds } from '@keiko/tokens'
import { settingKeys, type SettingKey } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'

const pad = (n: number) => String(n).padStart(2, '0')
const time = fc
  .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
  .map(([h, m]) => `${pad(h)}:${pad(m)}`)
const reminder = fc.record({ enabled: fc.boolean(), time })

/** A valid `value` param for every setting. Adding a setting without one fails to compile. */
const values: Record<SettingKey, fc.Arbitrary<JsonValue>> = {
  'general.language': fc.constantFrom('system', ...interfaceLanguages),
  'general.weekStart': fc.constantFrom('monday', 'sunday', 'saturday'),
  // A day start is a quarter hour.
  'general.dayStart': fc
    .tuple(fc.integer({ min: 0, max: 23 }), fc.constantFrom(0, 15, 30, 45))
    .map(([h, m]) => `${pad(h)}:${pad(m)}`),
  'general.startScreen': fc.constantFrom('home', 'decks', 'topics', 'lastScreen'),
  'general.resumeSession': fc.boolean(),
  'general.onboarded': fc.boolean(),
  'general.dailyReminder': reminder,
  'general.streakReminder': reminder,
  'review.scheduler': fc.constantFrom('fsrs', 'sm2'),
  'review.retention': fc.double({ min: 0.7, max: 0.99, noNaN: true }),
  'review.learningSteps': fc.array(
    fc
      .tuple(fc.integer({ min: 1, max: 999 }), fc.constantFrom('m', 'h', 'd'))
      .map(([n, u]) => `${n}${u}`),
    { minLength: 1, maxLength: 4 },
  ),
  'review.maxInterval': fc.integer({ min: 1, max: 36500 }),
  'review.learnAhead': fc.integer({ min: 0, max: 120 }),
  'review.buryRelated': fc.boolean(),
  'review.showIntervals': fc.boolean(),
  'review.autoplayAudio': fc.boolean(),
  'review.openMaterialOnAgain': fc.boolean(),
  'ai.enabled': fc.boolean(),
  'ai.model': fc.record({
    feature: fc.constantFrom('explain', 'chat', 'generation'),
    model: fc.string({ minLength: 1, maxLength: 20 }),
  }),
  'ai.effort': fc.record({
    feature: fc.constantFrom('explain', 'chat', 'generation'),
    effort: fc.constantFrom('low', 'medium', 'high', 'xhigh', 'max'),
  }),
  'ai.stepLimit': fc.integer({ min: 5, max: 100 }),
  'connectedApps.timeZone': fc.constantFrom(null, 'UTC', 'Europe/Paris', 'America/New_York'),
  'appearance.theme': fc.constantFrom('system', ...themeIds),
  'appearance.lightTheme': fc.constantFrom(...lightThemeIds),
  'appearance.darkTheme': fc.constantFrom(...darkThemeIds),
  'appearance.cardTextSize': fc.integer({ min: -2, max: 3 }),
  'appearance.cardFont': fc.constantFrom('serif', 'sans'),
  'appearance.density': fc.constantFrom('comfortable', 'compact'),
  'appearance.reduceMotion': fc.boolean(),
  'sync.auto': fc.boolean(),
  'sync.live': fc.boolean(),
  'sync.media': fc.boolean(),
}

const change = fc
  .constantFrom(...settingKeys)
  .chain((key) => values[key].map((value) => ({ key, value })))

/** What `settings.get` should show after setting `value` on `key`. */
function expected(state: Record<string, JsonValue>, key: SettingKey, value: JsonValue) {
  if (key === 'ai.effort') {
    const { feature, effort } = value as { feature: string; effort: string }
    return { ...state, [key]: { ...(state[key] as Record<string, JsonValue>), [feature]: effort } }
  }
  if (key !== 'ai.model') return { ...state, [key]: value }
  const { feature, model } = value as { feature: string; model: string }
  return { ...state, [key]: { ...(state[key] as Record<string, JsonValue>), [feature]: model } }
}

describe('settings', () => {
  test('any sequence of settings changes is stored, fully undone, then fully redone', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(change, { minLength: 1, maxLength: 6 }), async (changes) => {
        const { bus, runs } = createTestApp()
        const initial = await bus.query('settings.get', {})
        let state = initial

        for (const { key, value } of changes) {
          await bus.execute(`settings.${key}.set`, { value } as never)
          state = expected(state, key, value)
          expect(await bus.query('settings.get', {})).toEqual(state)
        }
        // Setting a value that's already there changes nothing and leaves no undo step.
        const steps = runs.filter(
          (run) => run.commandId.startsWith('settings.') && run.tables.length > 0,
        ).length
        for (let i = 0; i < steps; i++) await bus.execute('app.undo')
        expect(await bus.query('settings.get', {})).toEqual(initial)
        for (let i = 0; i < steps; i++) await bus.execute('app.redo')
        expect(await bus.query('settings.get', {})).toEqual(state)
      }),
      { numRuns: 50 },
    )
  })

  test('onboarding.complete and onboarding.skip mark this device as set up', async () => {
    for (const id of ['onboarding.complete', 'onboarding.skip'] as const) {
      const app = createTestApp()
      expect(
        (await app.bus.query('settings.get', { section: 'general' }))['general.onboarded'],
      ).toBe(false)
      await app.bus.execute(id)
      await app.bus.execute(id)
      expect(
        (await app.bus.query('settings.get', { section: 'general' }))['general.onboarded'],
      ).toBe(true)
    }
  })

  test('onboarding.state.get: an empty library is set up once the step is done, or as soon as it holds a deck', async () => {
    const setUp = async (app: ReturnType<typeof createTestApp>) =>
      (await app.bus.query('onboarding.state.get')).setUp
    const skipped = createTestApp()
    expect(await setUp(skipped)).toBe(false)
    await skipped.bus.execute('onboarding.skip')
    expect(await setUp(skipped)).toBe(true)

    const filled = createTestApp()
    await filled.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
    expect(await setUp(filled)).toBe(true)
  })

  test('constrained settings reject values outside their rules and change nothing', async () => {
    const { bus } = createTestApp()
    const before = await bus.query('settings.get', {})
    const invalid = [
      ['settings.review.retention.set', 0.5],
      ['settings.general.dayStart.set', '25:00'],
      ['settings.review.learningSteps.set', ['10']],
      ['settings.review.learningSteps.set', []],
      ['settings.appearance.cardTextSize.set', 4],
      ['settings.appearance.lightTheme.set', 'keikoDark'],
    ] as const

    for (const [id, value] of invalid) {
      await expect(bus.execute(id, { value } as never)).rejects.toMatchObject({
        code: 'invalidParams',
      })
    }
    expect(await bus.query('settings.get', {})).toEqual(before)
  })

  test('a stored value that is invalid reads as the default, and setting the default replaces it', async () => {
    const { bus, store } = createTestApp()
    const hlc = formatHlc({ ms: 1, counter: 0, node: 'other' })
    await store.merge([
      { table: 'settings', id: 'review.retention', hlc, row: { id: 'review.retention', value: 2 } },
    ])
    expect((await bus.query('settings.get', {}))['review.retention']).toBe(0.9)
    await bus.execute('settings.review.retention.set', { value: 0.9 })
    expect(await store.get('settings', 'review.retention')).toMatchObject({ value: 0.9 })
  })
})
