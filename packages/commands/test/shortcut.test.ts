import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

async function keysOf(app: ReturnType<typeof createTestApp>, commandId: string) {
  const list = await app.bus.query('command.list', {})
  return list.find((item) => item.id === commandId)?.keys
}

describe('shortcut', () => {
  test('shortcut.update binds a command to a new, normalized combination', async () => {
    const app = createTestApp()

    const result = await app.bus.execute('shortcut.update', {
      commandId: 'app.redo',
      keys: 'shift+mod+y',
    })

    expect(result).toEqual({})
    expect(await keysOf(app, 'app.redo')).toBe('Mod+Shift+Y')
  })

  test('shortcut.update refuses a combination in use and names the command using it', async () => {
    const app = createTestApp()

    const result = await app.bus.execute('shortcut.update', {
      commandId: 'app.redo',
      keys: 'Mod+Z',
    })

    expect(result).toEqual({ conflictWith: 'app.undo' })
    expect(await keysOf(app, 'app.redo')).toBe('Mod+Shift+Z')
  })

  test('undoing shortcut.update restores the previous binding', async () => {
    const app = createTestApp()
    await app.bus.execute('shortcut.update', { commandId: 'app.redo', keys: 'Mod+Y' })

    await app.bus.execute('app.undo')

    expect(await keysOf(app, 'app.redo')).toBe('Mod+Shift+Z')
  })

  test('shortcut.reset puts one or every command back on its default', async () => {
    const app = createTestApp()
    await app.bus.execute('shortcut.update', { commandId: 'app.undo', keys: 'Mod+U' })
    await app.bus.execute('shortcut.update', { commandId: 'app.redo', keys: 'Mod+Y' })

    await app.bus.execute('shortcut.reset', { commandId: 'app.undo' })
    expect(await keysOf(app, 'app.undo')).toBe('Mod+Z')
    expect(await keysOf(app, 'app.redo')).toBe('Mod+Y')

    await app.bus.execute('shortcut.reset', {})
    expect(await keysOf(app, 'app.redo')).toBe('Mod+Shift+Z')
  })

  test('undoing shortcut.reset restores the custom bindings', async () => {
    const app = createTestApp()
    await app.bus.execute('shortcut.update', { commandId: 'app.undo', keys: 'Mod+U' })
    await app.bus.execute('shortcut.update', { commandId: 'app.redo', keys: 'Mod+Y' })
    await app.bus.execute('shortcut.reset', {})

    await app.bus.execute('app.undo')

    expect(await keysOf(app, 'app.undo')).toBe('Mod+U')
    expect(await keysOf(app, 'app.redo')).toBe('Mod+Y')
  })
})
