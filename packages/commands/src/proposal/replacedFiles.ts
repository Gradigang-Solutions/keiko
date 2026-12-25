import type { JsonValue, ProposalItem } from '@keiko/core'
import type { NoteFile } from '../content/files.ts'
import { isNameMadeFor } from '../content/media.ts'

interface NoteParams {
  noteId?: string
  fields?: Record<string, string>
  files?: NoteFile[]
}

const paramsOf = (item: ProposalItem) => (item.params ?? {}) as unknown as NoteParams

const writesNote = ({ commandId }: ProposalItem) =>
  commandId === 'note.create' || commandId === 'note.update'

function textsLeft(items: readonly ProposalItem[]): string[] {
  const later = new Map<string, Set<string>>()
  return items
    .toReversed()
    .map((item) => {
      if (!writesNote(item)) return JSON.stringify(item.params).normalize('NFC')
      const { noteId, fields = {} } = paramsOf(item)
      const written = (noteId && later.get(noteId)) || new Set<string>()
      const left = Object.entries(fields).filter(([name]) => !written.has(name.toLowerCase()))
      if (noteId)
        later.set(
          noteId,
          new Set([...written, ...Object.keys(fields).map((name) => name.toLowerCase())]),
        )
      return left.map(([, text]) => text.normalize('NFC')).join('\n')
    })
    .toReversed()
}

const wordsIn = (text: string) => text.split(/[\s"'()<>[\]\\]+/)

export function withoutReplacedFiles(items: readonly ProposalItem[]): ProposalItem[] {
  const texts = textsLeft(items)
  const needed = ({ name, hash }: NoteFile) =>
    texts.some((text, i) => {
      const own = writesNote(items[i]!)
        ? paramsOf(items[i]!).files?.find((file) => file.name === name)
        : undefined
      if (own && own.hash !== hash) return false
      return text.includes(name) || wordsIn(text).some((word) => isNameMadeFor(word, name))
    })
  return items.map((item, at) => {
    const { files } = paramsOf(item)
    if (!writesNote(item) || !files) return item
    const kept = files.filter((file) => texts[at]!.includes(file.name) || needed(file))
    return kept.length === files.length
      ? item
      : {
          ...item,
          params: { ...(item.params as object), files: kept } as unknown as JsonValue,
        }
  })
}
