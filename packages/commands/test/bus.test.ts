import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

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
      bus.execute('settings.appearance.theme.set', { value: 'dark' }),
    ).rejects.toMatchObject({ code: 'syncLocked' })
    await bus.execute('settings.appearance.density.set', { value: 'compact' })
    expect(await bus.query('settings.get', { section: 'appearance' })).toMatchObject({
      'appearance.theme': 'system',
      'appearance.density': 'compact',
    })

    syncLock.unlock()
    await bus.execute('settings.appearance.theme.set', { value: 'dark' })
    expect(await bus.query('settings.get', {})).toMatchObject({ 'appearance.theme': 'dark' })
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
        flags: ['S', 'U'],
        location: 'Settings › Appearance',
        value: 'dark',
        options: ['light', 'dark', 'system'],
      },
    ])
    expect(await bus.query('command.list', { query: 'undo' })).toMatchObject([
      { id: 'app.undo', keys: 'Mod+Z' },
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
        'card.create',
        { deckId, type: 'basic', front: 'Q', back: 'A', tags: [] },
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
