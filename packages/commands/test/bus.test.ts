import { describe, expect, test, vi } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { createHlcClock, createSequentialIds } from '@keiko/core'
import { createMemoryStore } from '@keiko/data'
import { z } from 'zod'
import { createBus, type ReplayRecord } from '../src/bus.ts'
import { defineCommand } from '../src/define.ts'

describe('bus', () => {
  test('the AI changes settings directly but cannot call hidden commands', async () => {
    const { bus } = createTestApp()

    await bus.execute('settings.appearance.theme.set', { value: 'dark' }, { actor: 'ai' })
    await expect(
      bus.execute('settings.ai.enabled.set', { value: true }, { actor: 'ai' }),
    ).rejects.toMatchObject({ code: 'forbidden' })

    expect(await bus.query('settings.get', {})).toMatchObject({
      'appearance.theme': 'dark',
      'ai.enabled': false,
    })
  })

  test('while a sync holds the lock, synced changes wait but local changes and reads go on', async () => {
    const { bus, syncLock } = createTestApp()
    syncLock.lock()

    await expect(
      bus.execute('settings.general.weekStart.set', { value: 'sunday' }),
    ).rejects.toMatchObject({ code: 'syncLocked' })
    await bus.execute('settings.appearance.theme.set', { value: 'dark' })
    expect(await bus.query('settings.get', {})).toMatchObject({
      'general.weekStart': 'monday',
      'appearance.theme': 'dark',
    })

    syncLock.unlock()
    await bus.execute('settings.general.weekStart.set', { value: 'sunday' })
    expect(await bus.query('settings.get', {})).toMatchObject({ 'general.weekStart': 'sunday' })
  })

  test('a command that waited for a confirmation is refused if a sync locked meanwhile', async () => {
    let answer: ((ok: boolean) => void) | undefined
    const app = createTestApp({ confirm: () => new Promise((resolve) => (answer = resolve)) })
    const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    const { cardIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
    })

    const deleting = app.bus.execute('card.delete', { cardIds })
    await vi.waitFor(() => expect(answer).toBeDefined())
    app.syncLock.lock()
    answer!(true)

    await expect(deleting).rejects.toMatchObject({ code: 'syncLocked' })
    app.syncLock.unlock()
    expect(await app.bus.query('card.count', { query: '' })).toBe(1)
  })

  test('a run listener that throws fails neither the command nor its undo', async () => {
    const errors: unknown[] = []
    const app = createTestApp({ onListenerError: (error) => errors.push(error) })
    app.bus.onRun(() => {
      throw new Error('broken listener')
    })

    await app.bus.execute('settings.appearance.theme.set', { value: 'dark' })
    await app.bus.execute('app.undo')

    // Every run was reported, once, as a success.
    expect(errors).toHaveLength(app.runs.length)
    expect(app.runs.every((run) => run.status === 'ok')).toBe(true)
    expect(await app.bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'system' })
    // Undone once: the step left the undo stack, so redo brings it back.
    await app.bus.execute('app.redo')
    expect(await app.bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'dark' })
  })

  test('param keys a schema doesn’t declare are refused, inside unions too', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Deck', color: 'blue' })

    // Valid for another option of the union: zod would parse it as that one and drop the key.
    await expect(
      bus.execute('review.start', { scope: { kind: 'all', deckId } } as never),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await expect(
      bus.execute('settings.appearance.accent.set', {
        value: { custom: '#123456', junk: 1 },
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

  test('bus.preview returns the events a command would produce without changing anything', async () => {
    const { bus } = createTestApp()

    const { events } = await bus.preview('settings.appearance.theme.set', { value: 'dark' })

    expect(events).toMatchObject([
      {
        type: 'SettingChanged',
        data: { key: 'appearance.theme', value: 'dark', previous: 'system' },
      },
    ])
    expect(await bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'system' })
    await expect(bus.execute('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
  })

  test('command.list gives the palette titles, locations, values, options and shortcuts', async () => {
    const { bus } = createTestApp()
    await bus.execute('settings.appearance.theme.set', { value: 'dark' })

    expect(await bus.query('command.list', { query: 'theme' })).toEqual([
      {
        id: 'settings.appearance.theme.set',
        title: 'Theme',
        flags: ['L', 'U'],
        location: 'Settings › Appearance',
        value: 'dark',
        options: ['light', 'dark', 'system'],
        params: 'required',
      },
    ])
    expect(await bus.query('command.list', { query: 'undo' })).toMatchObject([
      { id: 'app.undo', keys: 'Mod+Z', params: 'none' },
    ])

    const forAi = await bus.query('command.list', { actor: 'ai' })
    expect(forAi.some((item) => item.id === 'settings.appearance.theme.set')).toBe(true)
    expect(forAi.some((item) => item.flags.includes('H'))).toBe(false)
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
    await bus.execute('settings.appearance.theme.set', { value: 'dark' })

    await expect(bus.preview('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
    expect(await bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'dark' })
  })
})

describe('prepare', () => {
  test('a prepare step calls the network before the transaction; a transaction may not, and a replay reuses what it returned', async () => {
    const names: string[] = []
    const account = { updateProfile: async (p: { name?: string }) => void names.push(p.name!) }
    const rename = defineCommand({
      id: 'test.rename',
      title: 'Rename',
      schema: z.object({ name: z.string() }),
      flags: ['S', 'H'],
      async prepare({ name }, ctx) {
        await ctx.services.account!.updateProfile({ name })
        return { name: name.toUpperCase() }
      },
      async execute(_params, ctx, prepared) {
        await ctx.store.emit('SettingChanged', 'general.weekStart', {
          key: 'general.weekStart',
          value: prepared.name,
          previous: null,
        })
      },
    })
    const inside = defineCommand({
      id: 'test.inside',
      title: 'Network inside',
      flags: ['L', 'H'],
      async execute(_params, ctx) {
        await ctx.services.account!.updateProfile({ name: 'never' })
      },
    })
    const store = createMemoryStore()
    const options = {
      store,
      localStore: createMemoryStore(),
      deviceId: 'device-1',
      clock: createHlcClock({ node: 'device-1', now: () => 1_000 }),
      ids: createSequentialIds('id'),
      eventIds: createSequentialIds('ev'),
      commands: [rename, inside],
      queries: [],
      services: { account: account as never },
    }
    const bus = createBus(options)

    await bus.execute('test.rename' as never, { name: 'ada' } as never)
    expect(names).toEqual(['ada'])
    const [entry] = (await store.outbox()) as unknown as ReplayRecord[]
    expect(entry).toMatchObject({ prepared: { name: 'ADA' } })
    await expect(bus.execute('test.inside' as never, undefined as never)).rejects.toMatchObject({
      code: 'failed',
    })
    expect(names).toEqual(['ada'])

    // Replayed elsewhere (a rebase), the prepared result is used: no network call again.
    const replayer = createBus({ ...options, store: createMemoryStore() })
    expect(await replayer.replay({ ...entry!, events: [] })).toMatchObject({ ok: true })
    expect(names).toEqual(['ada'])
  })
})
