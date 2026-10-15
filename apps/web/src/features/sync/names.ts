import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import type { Ask } from '@/lib/read'

/** The account's devices by id, for "from MacBook" (empty when they can't be listed). */
export function useDeviceNames(): (deviceId: string) => string {
  const t = useT()
  const { bus, deviceId: thisDevice } = useDevice()
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    bus
      .query('device.list')
      .then((devices) => setNames(new Map(devices.map((d) => [d.deviceId, d.name]))))
      .catch(() => {})
  }, [bus])
  return (deviceId) =>
    deviceId === thisDevice
      ? t('changes.thisDevice')
      : (names.get(deviceId) ?? t('changes.anotherDevice'))
}

/** Text without Markdown, HTML or cloze markers, for naming a card in one line. */
export function plain(text: string, length = 80): string {
  const flat = text
    .replaceAll(/<[^>]*>/g, ' ')
    .replaceAll(/\{\{c\d+::(.*?)(::.*?)?\}\}/g, '$1')
    .replaceAll(/[*_`#>~]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
  return flat.length > length ? `${flat.slice(0, length - 1)}…` : flat
}

const kinds: Record<string, MessageKey> = {
  card: 'conflicts.entity.card',
  note: 'conflicts.entity.note',
  deck: 'conflicts.entity.deck',
  topic: 'conflicts.entity.topic',
}

/**
 * What entities are called on screen (a card's front, a deck's name, a topic's path…), in one
 * query; a kind's name where there's nothing to call one.
 */
export async function entityNames(
  ask: Ask,
  entities: readonly { kind: string; id: string }[],
  t: (key: MessageKey) => string,
): Promise<string[]> {
  if (entities.length === 0) return []
  const names = await ask('entity.names.get', {
    entities: entities.map(({ kind, id }) => ({ kind, id })),
  })
  return entities.map((entity, i) => names[i] ?? t(kinds[entity.kind] ?? 'conflicts.entity.other'))
}
