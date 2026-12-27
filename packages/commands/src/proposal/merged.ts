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

const gone = (row: JsonValue | null) =>
  row === null || (row as { deleted?: boolean }).deleted === true

const makes = (item: ProposalItem) =>
  item.preview.some(
    ({ table, before, after }) =>
      (table === 'notes' || table === 'noteTypes') && gone(before) && !gone(after),
  )

const keyOf = (commandId: string, id: JsonValue | undefined) => `${commandId} ${String(id)}`

function noteAfter(
  maker: NonNullable<ItemImpact['note']>,
  items: readonly { item: ProposalItem; impact: ItemImpact }[],
): NonNullable<ItemImpact['note']> {
  const written = items.findLast(({ item }) => item.preview.some(({ table }) => table === 'notes'))
  const params = items.map(({ item }) => paramsOf(item))
  const proposed = Object.assign({}, ...params.map(({ fields }) => fields)) as Record<
    string,
    string
  >
  return {
    ...maker,
    after: written?.impact.note?.after ?? Object.values(proposed),
    fieldIds: written?.impact.note?.fieldIds ?? Object.keys(proposed),
    files: Object.assign(
      {},
      ...params.map(({ files }) =>
        Object.fromEntries(
          ((files ?? []) as unknown as NoteFile[]).map(({ name, hash }) => [name, hash]),
        ),
      ),
      ...items.map(({ impact }) => impact.note?.files),
    ) as Record<string, string>,
  }
}

function valueAfter(maker: ItemImpact, items: readonly ProposalItem[]): ItemImpact['value'] {
  if (maker.commandId !== 'noteType.create') return maker.value
  const last = items
    .flatMap((item) => item.preview)
    .findLast(({ table, after }) => table === 'noteTypes' && !gone(after))
  return last ? { before: null, after: (last.after as { name: string }).name } : maker.value
}

export function mergedImpacts(
  proposed: readonly ProposalItem[],
  impacts: readonly ItemImpact[],
  pending: boolean,
): ItemImpact[] {
  const makers = new Map<string, number>()
  const into = new Map<number, number[]>()
  const gone = new Set<number>()
  for (const [i, item] of proposed.entries()) {
    const { noteId, noteTypeId } = paramsOf(item)
    const isMaker = !pending || item.status === 'rejected' || makes(item)
    if (isMaker && item.commandId === 'note.create') makers.set(keyOf(item.commandId, noteId), i)
    if (isMaker && item.commandId === 'noteType.create')
      makers.set(keyOf(item.commandId, noteTypeId), i)
    const made = makerOf(item)
    const at = made?.id ? makers.get(keyOf(made.commandId, made.id)) : undefined
    if (at === undefined || proposed[at]!.status !== item.status) continue
    if (impacts[i]!.error && item.status === 'accepted') continue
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
        value: valueAfter(
          impact,
          pairs.map(({ item }) => item),
        ),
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
