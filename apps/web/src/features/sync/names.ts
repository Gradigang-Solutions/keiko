import type { ReadTables } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'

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

/** A note's first field, as plain text: what names it. */
const firstField = (fields: Record<string, string>) => plain(Object.values(fields)[0] ?? '')

/** What an entity is called on screen: a card's front, a deck's name, a topic's path… */
export async function entityName(
  synced: ReadTables,
  entity: { kind: string; id: string },
  t: (key: MessageKey) => string,
): Promise<string> {
  const fallback = t(kinds[entity.kind] ?? 'conflicts.entity.other')
  switch (entity.kind) {
    case 'card': {
      const card = await synced.get('cards', entity.id)
      const note = card && (await synced.get('notes', card.noteId))
      return (note && firstField(note.fields)) || fallback
    }
    case 'note': {
      const note = await synced.get('notes', entity.id)
      return (note && firstField(note.fields)) || fallback
    }
    case 'deck':
      return (await synced.get('decks', entity.id))?.name ?? fallback
    case 'topic':
      return (await synced.get('topics', entity.id))?.path ?? fallback
    case 'material':
      return (await synced.get('materials', entity.id))?.title ?? fallback
    default:
      return fallback
  }
}
