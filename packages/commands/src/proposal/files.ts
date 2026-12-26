import {
  mediaInUse,
  mediaNamesIn,
  mediaReferences,
  type JsonValue,
  type ProposalItem,
  type Row,
  type Transaction,
} from '@keiko/core'
import type { NoteFile } from '../content/files.ts'

interface FileParams {
  fields?: Record<string, string>
  templates?: { front?: string; back?: string }[]
  edits?: { replace: string }[]
  files?: NoteFile[]
}

const OF_NOTES = new Set(['note.create', 'note.update'])
const OF_TYPES = new Set(['noteType.create', 'noteType.update'])

const composed = (names: Iterable<string>) =>
  new Set([...names].map((name) => name.normalize('NFC')))

function namesFile(commandId: string, { fields, templates = [], edits = [] }: FileParams) {
  const texts = templates.flatMap(({ front = '', back = '' }) => [front, back])
  const names = composed([
    ...mediaReferences(null, (OF_NOTES.has(commandId) && fields) || {}),
    ...mediaNamesIn(texts.join('\n')),
  ])
  return ({ name }: NoteFile) =>
    names.has(name) || edits.some(({ replace }) => replace.includes(name))
}

/** A file belongs to the proposal: a change shows any its notes brought, one left out too. */
export function withFilesOf(items: readonly ProposalItem[]): (item: ProposalItem) => JsonValue {
  const known = new Map<string, NoteFile>()
  for (const status of ['rejected', 'accepted'] as const)
    for (const item of items)
      if (item.status === status && OF_NOTES.has(item.commandId))
        for (const file of (item.params as FileParams).files ?? []) known.set(file.name, file)
  return ({ commandId, params }) => {
    if (known.size === 0 || !(OF_NOTES.has(commandId) || OF_TYPES.has(commandId))) return params
    const given = params as FileParams
    const own = new Set(given.files?.map(({ name }) => name))
    const isNamed = namesFile(commandId, given)
    const more = [...known.values()].filter((file) => !own.has(file.name) && isNamed(file))
    return more.length === 0
      ? params
      : ({ ...given, files: [...(given.files ?? []), ...more] } as unknown as JsonValue)
  }
}

export interface HeldMedia {
  store: Transaction
  keepShown(): Promise<void>
}

/** Its files wait until every change is written: what nothing shows then isn't added. */
export function holdMedia(tx: Transaction): HeldMedia {
  const held = new Map<string, Row<'media'>>()
  const notes = new Set<string>()
  const store: Transaction = {
    ...tx,
    get: async (table, id) =>
      (table === 'media' ? (held.get(id) as never) : undefined) ?? tx.get(table, id),
    put: async (table, row) => {
      if (table === 'media') {
        held.set((row as Row<'media'>).id, row as Row<'media'>)
        return row as never
      }
      if (table === 'notes') notes.add((row as Row<'notes'>).id)
      return tx.put(table, row)
    },
  }
  return {
    store,
    async keepShown() {
      if (held.size === 0) return
      const named = new Set<string>()
      const see = (names: Iterable<string>) => {
        for (const name of composed(names)) named.add(name)
      }
      for (const note of await tx.getMany('notes', [...notes]))
        if (note && !note.deleted) see(mediaReferences(null, note.fields))
      for (const type of await tx.all('noteTypes'))
        if (!type.deleted) see(mediaReferences(type, {}))
      for (const row of held.values()) if (mediaInUse(row.name, named)) await tx.put('media', row)
    },
  }
}
