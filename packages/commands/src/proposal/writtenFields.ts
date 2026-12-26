import type { NoteRow, NoteType, ProposalItem } from '@keiko/core'
import { noteTypeOf } from '../content/lookup.ts'
import type { QueryContext } from '../define.ts'

/** @public Named in the declarations emitted for what returns it. */
export interface WrittenField {
  id: string
  name: string
  value: string
  itemId: string
  key: string
}

interface NoteParams {
  noteId?: string
  noteTypeId?: string
  fields?: Record<string, string>
}

interface Written extends Omit<WrittenField, 'id'> {
  fieldId: string | null
}

const nameKey = (name: string) => name.trim().toLowerCase()

export async function writtenFields(
  ctx: QueryContext,
  items: readonly ProposalItem[],
): Promise<(itemIds: readonly string[]) => WrittenField[]> {
  const types = new Map<string, NoteType>()
  const typeOfNote = new Map<string, string>()
  const written = new Map<string, { noteId: string | undefined; fields: Written[] }>()
  const typeOf = async (id: string | undefined) => {
    if (!id) return undefined
    const known = types.get(id)
    if (known) return known
    const stored = await noteTypeOf(ctx.store, id)
    if (stored) types.set(id, stored)
    return stored
  }
  const ordered = [
    ...items.filter((item) => item.status === 'accepted'),
    ...items.filter((item) => item.status !== 'accepted'),
  ]
  for (const item of ordered) {
    let noteWritten: string | undefined
    for (const { table, id, after } of item.preview) {
      if (table === 'noteTypes' && after) types.set(id, after as unknown as NoteType)
      if (table === 'notes' && after) {
        noteWritten = id
        typeOfNote.set(id, (after as unknown as NoteRow).noteTypeId)
      }
    }
    if (item.commandId !== 'note.create' && item.commandId !== 'note.update') continue
    const params = item.params as NoteParams
    const noteId = params.noteId ?? noteWritten
    const typeId =
      (noteId && typeOfNote.get(noteId)) ??
      params.noteTypeId ??
      (noteId ? (await ctx.store.get('notes', noteId))?.noteTypeId : undefined)
    if (noteId && typeId) typeOfNote.set(noteId, typeId)
    const type = await typeOf(typeId)
    written.set(item.itemId, {
      noteId,
      fields: Object.entries(params.fields ?? {}).map(([key, value]) => ({
        name: key,
        value,
        itemId: item.itemId,
        key,
        fieldId: type?.fields.find((field) => nameKey(field.name) === nameKey(key))?.id ?? null,
      })),
    })
  }
  return (itemIds) => {
    const last = new Map<string, Written>()
    let type: NoteType | undefined
    for (const id of itemIds) {
      const own = written.get(id)
      if (!own) continue
      type = types.get((own.noteId && typeOfNote.get(own.noteId)) ?? '') ?? type
      for (const field of own.fields) last.set(field.fieldId ?? nameKey(field.key), field)
    }
    const place = new Map(type?.fields.map((field, i) => [field.id, { name: field.name, i }]))
    return [...last]
      .map(([id, field]) => ({ id, ...field }))
      .filter(({ fieldId }) => fieldId === null || !type || place.has(fieldId))
      .toSorted(
        (a, b) => (place.get(a.fieldId ?? '')?.i ?? 0) - (place.get(b.fieldId ?? '')?.i ?? 0),
      )
      .map(({ id, fieldId, name, value, itemId, key }) => ({
        id,
        name: place.get(fieldId ?? '')?.name ?? name,
        value,
        itemId,
        key,
      }))
  }
}
