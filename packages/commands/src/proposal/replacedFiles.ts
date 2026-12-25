import { mediaNamesIn, type JsonValue, type ProposalItem } from '@keiko/core'
import type { NoteFile } from '../content/files.ts'
import { sourceNameOf } from '../content/media.ts'

interface NoteParams {
  noteId?: string
  fields?: Record<string, string>
  files?: NoteFile[]
}

const paramsOf = (item: ProposalItem) => (item.params ?? {}) as unknown as NoteParams

const writesNote = ({ commandId }: ProposalItem) =>
  commandId === 'note.create' || commandId === 'note.update'

const MOVES_FIELDS = /^(?:noteType\.field\.\w+|note\.type\.set)$/

function stringsIn(value: JsonValue): string[] {
  if (typeof value === 'string') return [value]
  if (value === null || typeof value !== 'object') return []
  return Object.values(value).flatMap((part) => stringsIn(part as JsonValue))
}

const namesIn = (texts: readonly string[]) =>
  new Set(
    texts.flatMap((text) =>
      [...mediaNamesIn(text), ...text.split(/[\s"'()<>[\]\\]+/)].map((name) =>
        name.normalize('NFC'),
      ),
    ),
  )

interface Shown {
  names: Set<string>
  replaced: Set<string>
}

function shownBy(items: readonly ProposalItem[]): Shown[] {
  const later = new Map<string, Set<string>>()
  return items
    .toReversed()
    .map((item) => {
      if (MOVES_FIELDS.test(item.commandId)) later.clear()
      if (!writesNote(item))
        return { names: namesIn(stringsIn(item.params)), replaced: new Set<string>() }
      const { noteId, fields = {} } = paramsOf(item)
      const rewritten = (noteId && later.get(noteId)) || new Set<string>()
      const texts = Object.entries(fields).map(
        ([name, text]) => [name.trim().toLowerCase(), text] as const,
      )
      const pick = (isRewritten: boolean) =>
        namesIn(
          texts.filter(([name]) => rewritten.has(name) === isRewritten).map(([, text]) => text),
        )
      const shown = { names: pick(false), replaced: pick(true) }
      if (noteId) later.set(noteId, new Set([...rewritten, ...texts.map(([name]) => name)]))
      return shown
    })
    .toReversed()
}

export function withoutReplacedFiles(items: readonly ProposalItem[]): ProposalItem[] {
  if (!items.some((item) => item.commandId === 'note.update')) return [...items]
  const shown = shownBy(items)
  const users = new Map<string, Set<number>>()
  for (const [i, { names }] of shown.entries())
    for (const name of names)
      for (const known of [name, sourceNameOf(name)])
        if (known !== null) users.set(known, (users.get(known) ?? new Set()).add(i))
  const filesOf = items.map(
    (item) =>
      new Map(
        (writesNote(item) ? (paramsOf(item).files ?? []) : []).map(({ name, hash }) => [
          name,
          hash,
        ]),
      ),
  )
  const needs = new Map<string, Set<string | undefined>>()
  for (const [name, at] of users)
    needs.set(name, new Set([...at].map((i) => filesOf[i]!.get(name))))
  const isReplaced = (at: number, { name, hash }: NoteFile) => {
    const { names, replaced } = shown[at]!
    const others = needs.get(name)
    return replaced.has(name) && !names.has(name) && !others?.has(undefined) && !others?.has(hash)
  }
  return items.map((item, at) => {
    const { files } = paramsOf(item)
    if (!writesNote(item) || !files) return item
    const kept = files.filter((file) => !isReplaced(at, file))
    return kept.length === files.length
      ? item
      : {
          ...item,
          params: { ...(item.params as object), files: kept } as unknown as JsonValue,
        }
  })
}
