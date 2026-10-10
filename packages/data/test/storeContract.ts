import type { KeikoEvent, Store } from '@keiko/core'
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

/** Behaviour every `Store` implementation must share. Run it against each backend. */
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

    test('reset rebuilds every table from a list of events, all or nothing', async () => {
      const store = createStore()
      await store.transaction(async (tx) => tx.append(settingChanged('appearance.theme', 'dark')))
      const resets: boolean[] = []
      store.subscribe((change) => resets.push(change.reset === true))

      await store.reset([settingChanged('general.weekStart', 'sunday')])
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(await store.events()).toHaveLength(1)

      await expect(store.reset([settingChanged('', 'broken')])).rejects.toThrow(
        'Invalid SettingChanged data',
      )
      expect(await store.all('settings')).toEqual([{ id: 'general.weekStart', value: 'sunday' }])
      expect(resets).toEqual([true])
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
