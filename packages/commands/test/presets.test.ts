import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'
import { DAY, nextReviewId } from './study.ts'

const MINUTE = 1 / 1440

describe('preset', () => {
  test('decks using a preset share its settings; a deck’s override wins; deleting it falls back', async () => {
    const app = await seededApp()
    const { biology, chemistry } = app.ids.decks
    const presetId = '0199e000-0000-7000-8000-000000000001'
    await app.bus.execute('preset.create', {
      name: 'Exam',
      newPerDay: 5,
      learningSteps: ['5m', '1h'],
      presetId,
    })
    await app.bus.execute('deck.preset.set', { deckId: chemistry, presetId })
    await app.bus.execute('deck.preset.set', { deckId: biology, presetId })
    await app.bus.execute('deck.settings.update', { deckId: chemistry, newPerDay: 9 })
    const effective = async (deckId: string) =>
      (await app.bus.query('deck.get', { deckId })).effective
    const again = async (cardId: string) =>
      (await app.bus.query('review.intervals.get', { cardId })).again

    expect(await effective(chemistry)).toMatchObject({ newPerDay: 9, learningSteps: ['5m', '1h'] })
    expect(await effective(biology)).toMatchObject({ newPerDay: 5 })
    // A retry with the caller's id returns it, whatever changed since; the same name with other
    // settings is refused rather than applied.
    await app.bus.execute('preset.update', { presetId, newPerDay: 6 })
    expect(
      await app.bus.execute('preset.create', { name: 'Exam', newPerDay: 5, presetId }),
    ).toEqual({ presetId })
    await expect(
      app.bus.execute('preset.create', { name: 'exam', newPerDay: 1 }),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await effective(biology)).toMatchObject({ newPerDay: 6 })
    expect(await app.bus.query('deck.get', { deckId: chemistry })).toMatchObject({ presetId })

    // A card answered Again waits the first learning step.
    const acid = app.ids.cards.acid[0]!
    await app.bus.execute('review.grade', {
      sessionId: nextReviewId(),
      cardId: acid,
      rating: 'again',
      durationMs: 1000,
      revealMs: 500,
      reviewId: nextReviewId(),
    })
    const now = app.clock.now()
    expect(await app.bus.query('card.get', { cardId: acid })).toMatchObject({
      due: now + 5 * 60_000,
    })

    // Changing the preset changes every deck using it (Molecular inherits Biology's), and
    // reschedules their cards.
    await app.bus.execute('preset.update', { presetId, learningSteps: ['2m', '1h'] })
    expect(await again(app.ids.cards.krebs)).toBeCloseTo(2 * MINUTE)
    expect(await app.bus.query('card.get', { cardId: acid })).toMatchObject({
      due: now + 2 * 60_000,
    })

    await app.bus.execute('preset.delete', { presetId }, { confirmed: true })
    expect(await effective(chemistry)).toMatchObject({ newPerDay: 9, learningSteps: ['1m', '10m'] })
    expect(await again(app.ids.cards.acid[1]!)).toBeCloseTo(MINUTE)
    // A deleted preset's id never shows.
    expect(await app.bus.query('deck.get', { deckId: chemistry })).toMatchObject({
      presetId: null,
    })
    await app.bus.execute('app.undo')
    expect(await again(app.ids.cards.acid[1]!)).toBeCloseTo(2 * MINUTE)

    // Made again under its id, it applies to its decks again, and their cards follow.
    await app.bus.execute('preset.delete', { presetId }, { confirmed: true })
    await app.bus.execute('preset.create', { name: 'Exam', learningSteps: ['7m'], presetId })
    expect(await app.bus.query('card.get', { cardId: acid })).toMatchObject({
      due: now + 7 * 60_000,
    })
  })

  test('a subdeck inherits its parent’s settings and preset, unless it names a preset of its own', async () => {
    const app = await seededApp()
    const { biology, molecular } = app.ids.decks
    const { presetId: exam } = await app.bus.execute('preset.create', {
      name: 'Exam',
      learningSteps: ['5m', '1h'],
      relearningSteps: ['30m'],
    })
    const { presetId: light } = await app.bus.execute('preset.create', {
      name: 'Light',
      newPerDay: 3,
    })
    await app.bus.execute('deck.preset.set', { deckId: biology, presetId: exam })
    const effective = async (deckId: string) =>
      (await app.bus.query('deck.get', { deckId })).effective

    expect(await effective(molecular)).toMatchObject({
      learningSteps: ['5m', '1h'],
      relearningSteps: ['30m'],
    })

    // Its own preset: the parent's no longer applies, and what it leaves unset is global.
    await app.bus.execute('deck.preset.set', { deckId: molecular, presetId: light })
    expect(await effective(molecular)).toMatchObject({
      newPerDay: 3,
      learningSteps: ['1m', '10m'],
      relearningSteps: ['10m'],
    })
    // Relearning follows the deck's own learning steps when nothing sets it.
    await app.bus.execute('deck.settings.update', {
      deckId: molecular,
      learningSteps: ['2m', '3h'],
    })
    expect(await effective(molecular)).toMatchObject({ relearningSteps: ['3h'] })
  })

  test('a deck uses the preset it studies with: preset: search and preset counts follow inheritance', async () => {
    const app = await seededApp()
    const { biology, molecular } = app.ids.decks
    const { presetId } = await app.bus.execute('preset.create', { name: 'Exam', newPerDay: 4 })
    await app.bus.execute('deck.preset.set', { deckId: biology, presetId })
    const using = async () => ({
      cards: await app.bus.query('card.count', { query: 'preset:Exam' }),
      decks: (await app.bus.query('preset.get', { presetId })).deckIds.toSorted(),
      listed: (await app.bus.query('preset.list', undefined)).find((p) => p.id === presetId)?.decks,
    })
    // Molecular inherits Biology's preset: its cards study with it, and it counts as using it.
    expect(await using()).toEqual({ cards: 3, decks: [biology, molecular].toSorted(), listed: 2 })
    // Once it stops inheriting, it studies with the global settings, and nothing says otherwise.
    await app.bus.execute('deck.settings.update', { deckId: molecular, inheritFromParent: false })
    expect((await app.bus.query('deck.get', { deckId: molecular })).effective).toMatchObject({
      newPerDay: 20,
    })
    expect(await using()).toEqual({ cards: 0, decks: [biology], listed: 1 })
  })

  test('Anki’s SM-2 settings shape SM-2 intervals', async () => {
    const app = await seededApp()
    const { presetId } = await app.bus.execute('preset.create', {
      name: 'Anki SM-2',
      scheduler: 'sm2',
      learningSteps: ['10m'],
      startingEase: 2,
      easyBonus: 1.5,
      hardMultiplier: 1.5,
      intervalModifier: 2,
      lapseMultiplier: 0.5,
      minimumLapseInterval: 2,
      graduatingInterval: 3,
      easyInterval: 6,
    })
    await app.bus.execute('deck.preset.set', { deckId: app.ids.decks.molecular, presetId })
    const cardId = app.ids.cards.krebs
    const intervals = () => app.bus.query('review.intervals.get', { cardId })
    const grade = (rating: 'good' | 'again') =>
      app.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId,
        rating,
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })

    // Graduating: the Good and Easy intervals.
    expect(await intervals()).toMatchObject({ good: 3, easy: 6 })
    await grade('good')
    app.clock.advance(3 * DAY)
    // A 3-day card at ease 2, interval modifier 2: Hard 3 × 1.5 × 2, Good 3 × 2 × 2, Easy × 1.5.
    expect(await intervals()).toMatchObject({ hard: 9, good: 12, easy: 18 })

    // A hard multiplier of 1 or less: no floor above the interval for Hard, and Good is held
    // above the interval rather than above Hard (as Anki).
    await app.bus.execute('preset.update', { presetId, hardMultiplier: 1, intervalModifier: 1 })
    expect(await intervals()).toMatchObject({ hard: 3, good: 6, easy: 9 })

    // A lapse keeps half the interval, at least the minimum, and relearning graduates to it.
    await grade('again')
    expect(await intervals()).toMatchObject({ good: 2 })
  })
})
