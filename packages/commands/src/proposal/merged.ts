import type { JsonValue, ProposalItem } from '@keiko/core'
import type { NoteFile } from '../content/files.ts'
import type { ItemImpact } from './impact.ts'

const TYPE_CHANGES = /^noteType\.(?:update|rename|field\.\w+|template\.\w+)$/

const paramsOf = (item: ProposalItem) => (item.params ?? {}) as Record<string, JsonValue>

function makerOf(item: ProposalItem): { commandId: string; id: JsonValue | undefined } | null {
  const { noteId, noteTypeId } = paramsOf(item)
  if (item.commandId === 'note.update') return { commandId: 'note.create', id: noteId }
  if (TYPE_CHANGES.test(item.commandId)) return { commandId: 'noteType.create', id: noteTypeId }
  return null
}

const keyOf = (commandId: string, id: JsonValue | undefined) => `${commandId} ${String(id)}`

function noteAfter(
  maker: NonNullable<ItemImpact['note']>,
  items: readonly { item: ProposalItem; impact: ItemImpact }[],
): NonNullable<ItemImpact['note']> {
  const written = items.findLast(({ item }) => item.preview.some(({ table }) => table === 'notes'))
  const params = items.map(({ item }) => paramsOf(item))
  return {
    ...maker,
    after:
      written?.impact.note?.after ??
      Object.values(
        Object.assign({}, ...params.map(({ fields }) => fields)) as Record<string, string>,
      ),
    files: Object.assign(
      {},
      ...items.map(({ impact }) => impact.note?.files),
      ...params.map(({ files }) =>
        Object.fromEntries(
          ((files ?? []) as unknown as NoteFile[]).map(({ name, hash }) => [name, hash]),
        ),
      ),
    ) as Record<string, string>,
  }
}

export function mergedImpacts(
  proposed: readonly ProposalItem[],
  impacts: readonly ItemImpact[],
): ItemImpact[] {
  const makers = new Map<string, number>()
  const into = new Map<number, number[]>()
  const gone = new Set<number>()
  for (const [i, item] of proposed.entries()) {
    const { noteId, noteTypeId } = paramsOf(item)
    if (item.commandId === 'note.create') makers.set(keyOf(item.commandId, noteId), i)
    if (item.commandId === 'noteType.create') makers.set(keyOf(item.commandId, noteTypeId), i)
    const made = makerOf(item)
    const at = made?.id ? makers.get(keyOf(made.commandId, made.id)) : undefined
    if (at === undefined || impacts[i]!.error || proposed[at]!.status !== item.status) continue
    into.set(at, [...(into.get(at) ?? []), i])
    gone.add(i)
  }
  return impacts.flatMap((impact, i) => {
    if (gone.has(i)) return []
    const later = into.get(i)
    if (!later) return [impact]
    const pairs = [i, ...later].map((at) => ({ item: proposed[at]!, impact: impacts[at]! }))
    const shown = pairs.flatMap((pair) => (pair.impact.images ? [pair.impact.images] : []))
    return [
      {
        ...impact,
        merged: later.map((at) => proposed[at]!.itemId),
        note: impact.note && noteAfter(impact.note, pairs),
        images: shown[0]
          ? {
              noteType: shown[0].noteType,
              files: Object.assign({}, ...shown.map(({ files }) => files)) as Record<
                string,
                string
              >,
            }
          : null,
      },
    ]
  })
}
