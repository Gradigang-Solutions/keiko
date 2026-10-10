import type { DeviceStore, KeikoEvent, Store } from '@keiko/core'
import { describe, expect, test } from 'vitest'

let n = 0
function settingChanged(key: string, value: string): KeikoEvent {
  n++
  return {
    id: `event-${n}`,
    seq: null,
    epoch: 'epoch-1',
    type: 'SettingChanged',
    version: 1,
    entity: { kind: 'setting', id: key },
    data: { key, value, previous: null },
    meta: {
      commandId: 'settings.appearance.theme.set',
      commandRunId: `run-${n}`,
      actor: 'user',
      deviceId: 'device-1',
      hlc: `${String(n).padStart(15, '0')}:00000:device-1`,
    },
  }
}

/** Behaviour every `Store` must share (devices and the server). Run it against each backend. */
export function storeContract(name: string, createStore: () => Store) {
  describe(`${name} store contract`, () => {
    test('a committed transaction appends its events, updates projections and notifies', async () => {
      const store = createStore()
      const changes: string[][] = []
      store.subscribe((change) => changes.push(change.events.map((e) => e.id)))

      const { result, events } = await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'light'))
        await tx.append(settingChanged('appearance.theme', 'dark'))
        return (await tx.get('settings', 'appearance.theme'))?.value
      })

      expect(result).toBe('dark')
      expect(await store.get('settings', 'appearance.theme')).toEqual({
        id: 'appearance.theme',
        value: 'dark',
      })
      expect((await store.events()).map((e) => e.id)).toEqual(events.map((e) => e.id))
      expect(changes).toEqual([events.map((e) => e.id)])
    })

    test('a failed or dry-run transaction leaves no events and no changes', async () => {
      const store = createStore()
      await store.transaction(async (tx) =>
        tx.append(settingChanged('general.weekStart', 'monday')),
      )
      const before = { rows: await store.all('settings'), events: await store.events() }

      await expect(
        store.transaction(async (tx) => {
          await tx.append(settingChanged('general.weekStart', 'sunday'))
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')
      const dryRun = await store.transaction(
        async (tx) => tx.append(settingChanged('general.weekStart', 'saturday')),
        { dryRun: true },
      )

      expect(dryRun.events).toHaveLength(1)
      expect(await store.all('settings')).toEqual(before.rows)
      expect(await store.events()).toEqual(before.events)
    })

    test('an invalid event is rejected and nothing is written', async () => {
      const store = createStore()
      const invalid = { ...settingChanged('', 'dark') }

      await expect(store.transaction(async (tx) => tx.append(invalid))).rejects.toThrow(
        'Invalid SettingChanged data',
      )
      expect(await store.all('settings')).toEqual([])
      expect(await store.events()).toEqual([])
    })
  })
}

/** What a device's store adds (outbox, meta, rebuild, backups). Run it against device backends. */
export function deviceStoreContract(name: string, createStore: () => DeviceStore) {
  describe(`${name} device store contract`, () => {
    test('rebuild replaces events, tables, outbox and meta from the current contents, all or nothing', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 1 })
      })
      await store.setMeta('sync', { base: 1 })
      const resets: boolean[] = []
      store.subscribe((change) => resets.push(change.reset === true))

      await store.rebuild((current) => ({
        events: [settingChanged('general.weekStart', 'sunday')],
        outbox: [...current.outbox, { run: 2 }],
        meta: { ...current.meta, other: true },
      }))
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(await store.events()).toHaveLength(1)
      expect(await store.outbox()).toEqual([{ run: 1 }, { run: 2 }])
      expect(await store.meta('sync')).toEqual({ base: 1 })

      await expect(
        store.rebuild(() => ({ events: [settingChanged('', 'broken')], outbox: [], meta: {} })),
      ).rejects.toThrow('Invalid SettingChanged data')
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(await store.outbox()).toEqual([{ run: 1 }, { run: 2 }])
      expect(await store.meta('other')).toBe(true)
      expect(resets).toEqual([true])
    })

    test('the outbox commits and rolls back with its transaction', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 'kept' })
      })
      await expect(
        store.transaction(async (tx) => {
          tx.enqueue({ run: 'failed' })
          throw new Error('boom')
        }),
      ).rejects.toThrow('boom')
      await store.transaction(async (tx) => tx.enqueue({ run: 'dry' }), { dryRun: true })

      expect(await store.outbox()).toEqual([{ run: 'kept' }])
      await store.setMeta('gone', 1)
      await store.setMeta('gone', undefined)
      expect(await store.meta('gone')).toBeUndefined()
    })

    test('backups keep a copy of events and outbox, taken atomically with a rebuild', async () => {
      const store = createStore()
      await store.transaction(async (tx) => {
        await tx.append(settingChanged('appearance.theme', 'dark'))
        tx.enqueue({ run: 'mine' })
      })

      await store.rebuild(() => ({ events: [], outbox: [], meta: {} }), {
        backup: { id: 'before-discard', at: 100 },
      })
      await store.backup({ id: 'empty', at: 200 })

      expect(await store.backups()).toEqual([
        { id: 'before-discard', at: 100 },
        { id: 'empty', at: 200 },
      ])
      expect(await store.readBackup('before-discard')).toMatchObject({
        events: [{ type: 'SettingChanged' }],
        outbox: [{ run: 'mine' }],
      })
      await store.deleteBackup('before-discard')
      expect((await store.backups()).map((b) => b.id)).toEqual(['empty'])
      expect(await store.contents()).toEqual({ events: [], outbox: [], meta: {} })
    })
  })
}
