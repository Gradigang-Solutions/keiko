import { describe, expect, test } from 'vitest'
import { createTestApp, createTestStore } from '../src/testing/index.ts'
import { createHlcClock, createSequentialIds } from '@keiko/core'
import { themeIds } from '@keiko/tokens'
import { z } from 'zod'
import { createBus } from '../src/bus.ts'
import { defineCommand } from '../src/define.ts'

describe('bus', () => {
  test('a setting the AI changes is proposed, not applied; its own switch is out of reach', async () => {
    const { bus } = createTestApp()

    expect(
      await bus.call('ai', 'settings.appearance.theme.set', { value: 'keikoDark' }, {}),
    ).toMatchObject({ status: 'proposed' })
    await expect(
      bus.execute('settings.ai.enabled.set', { value: true }, { actor: 'ai' }),
    ).rejects.toMatchObject({ code: 'forbidden' })

    expect(await bus.query('settings.get', {})).toMatchObject({
      'appearance.theme': 'system',
      'ai.enabled': false,
    })
  })

  test('a query runs in the time zone it is given', async () => {
    const { bus } = createTestApp({ start: Date.UTC(2026, 9, 29, 20), timeZone: 'UTC' })

    expect((await bus.query('review.today.get')).day).toBe('2026-10-29')
    // 09:00 the next morning in Auckland (UTC+13).
    expect(
      (await bus.query('review.today.get', undefined, { timeZone: 'Pacific/Auckland' })).day,
    ).toBe('2026-10-30')
  })

  test('a run listener that throws fails neither the command nor its undo', async () => {
    const errors: unknown[] = []
    const app = createTestApp({ onListenerError: (error) => errors.push(error) })
    app.bus.onRun(() => {
      throw new Error('broken listener')
    })

    await app.bus.execute('settings.appearance.theme.set', { value: 'keikoDark' })
    await app.bus.execute('app.undo')

    expect(errors).toHaveLength(app.runs.length)
    expect(app.runs.every((run) => run.status === 'ok')).toBe(true)
    expect(await app.bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'system' })
    await app.bus.execute('app.redo')
    expect(await app.bus.query('settings.get', {})).toMatchObject({
      'appearance.theme': 'keikoDark',
    })
  })

  test('param keys a schema doesn’t declare are refused, inside unions too', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Deck', color: 'blue' })

    // Valid for another option of the union: zod would parse it as that one and drop the key.
    await expect(
      bus.execute('review.start', { scope: { kind: 'all', deckId } } as never),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await expect(
      bus.execute('settings.general.dailyReminder.set', {
        value: { enabled: true, time: '09:00', junk: 1 },
      } as never),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await expect(
      bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: 'Q', Back: 'A' },
        tgs: [],
      } as never),
    ).rejects.toMatchObject({ code: 'invalidParams' })
  })

  test('bus.preview returns the rows a command would change without changing anything', async () => {
    const { bus } = createTestApp()

    const { changes } = await bus.preview('settings.appearance.theme.set', { value: 'keikoDark' })

    expect(changes).toMatchObject([
      {
        table: 'deviceSettings',
        id: 'appearance.theme',
        before: null,
        after: { id: 'appearance.theme', value: 'keikoDark' },
      },
    ])
    expect(await bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'system' })
    await expect(bus.execute('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
  })

  test('command.list gives the palette titles, locations, values, options and shortcuts', async () => {
    const { bus } = createTestApp()
    await bus.execute('settings.appearance.theme.set', { value: 'keikoDark' })

    expect(await bus.query('command.list', { query: 'theme' })).toContainEqual({
      id: 'settings.appearance.theme.set',
      title: 'Theme',
      writes: true,
      ai: 'propose',
      location: 'Settings › Appearance',
      value: 'keikoDark',
      options: ['system', ...themeIds],
      params: 'required',
    })
    expect(await bus.query('command.list', { query: 'redo' })).toMatchObject([
      { id: 'app.redo', keys: 'Mod+Shift+Z', params: 'none' },
    ])

    const forAi = await bus.query('command.list', { actor: 'ai' })
    expect(forAi.some((item) => item.id === 'settings.review.showIntervals.set')).toBe(true)
    expect(forAi.some((item) => item.id === 'settings.appearance.theme.set')).toBe(true)
    expect(forAi.some((item) => item.ai === 'never')).toBe(false)
  })
})

describe('bus with content', () => {
  test('a data change from the AI must be proposed and is never applied directly', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Physics', color: 'blue' })

    await expect(
      bus.execute(
        'note.create',
        { deckId, noteTypeId: 'basic', fields: { Front: 'Q', Back: 'A' }, tags: [] },
        { actor: 'ai' },
      ),
    ).rejects.toMatchObject({ code: 'proposalRequired' })
    expect(await bus.query('card.count', { query: '' })).toBe(0)
  })

  test('previewing a command that writes nothing is refused instead of run', async () => {
    const { bus } = createTestApp()
    await bus.execute('settings.appearance.theme.set', { value: 'keikoDark' })

    await expect(bus.preview('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
    expect(await bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'keikoDark' })
  })
})

describe('prepare', () => {
  test('a prepare step calls the network before the transaction; a transaction may not', async () => {
    const names: string[] = []
    const account = { updateProfile: async (p: { name?: string }) => void names.push(p.name!) }
    const rename = defineCommand({
      id: 'test.rename',
      title: 'Rename',
      schema: z.object({ name: z.string() }),
      writes: true,
      ai: 'never',
      async prepare({ name }, ctx) {
        await ctx.services.account!.updateProfile({ name })
        return { name: name.toUpperCase() }
      },
      async execute(_params, ctx, prepared) {
        await ctx.store.put('settings', { id: 'general.weekStart', value: prepared.name })
      },
    })
    const inside = defineCommand({
      id: 'test.inside',
      title: 'Network inside',
      writes: true,
      ai: 'never',
      async execute(_params, ctx) {
        await ctx.services.account!.updateProfile({ name: 'never' })
      },
    })
    const store = createTestStore()
    const bus = createBus({
      store,
      deviceId: 'device-1',
      clock: createHlcClock({ node: 'device-1', now: () => 1_000 }),
      ids: createSequentialIds('id'),
      runIds: createSequentialIds('run'),
      commands: [rename, inside],
      queries: [],
      services: { account: account as never },
    })

    await bus.execute('test.rename' as never, { name: 'ada' } as never)
    expect(names).toEqual(['ada'])
    expect(await store.get('settings', 'general.weekStart')).toMatchObject({ value: 'ADA' })
    await expect(bus.execute('test.inside' as never, undefined as never)).rejects.toMatchObject({
      code: 'failed',
    })
    expect(names).toEqual(['ada'])
  })
})
