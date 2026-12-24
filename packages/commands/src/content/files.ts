import { isFileHash, mediaNamesIn, renameMedia, type NoteType, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { withoutCode } from './checks.ts'
import { keepMedia, mediaName, mediaNameFor } from './media.ts'

const noteFile = z.object({
  name: mediaName,
  hash: z.string().refine(isFileHash, 'A file id (its SHA-256)'),
  size: z.number().int().min(0),
})

export type NoteFile = z.output<typeof noteFile>

export const noteFiles = z.array(noteFile).optional().meta({ internal: true })

type Values = Record<string, string>

const composed = (name: string) => name.normalize('NFC')

const mapped = (values: Values, change: (text: string) => string): Values =>
  Object.fromEntries(Object.entries(values).map(([key, text]) => [key, change(text)]))

const namesIn = (values: Values) =>
  new Set(Object.values(values).flatMap((text) => [...mediaNamesIn(text)]))

export function filesNamed(
  values: Values,
  files: ReadonlyMap<string, NoteFile>,
): { values: Values; files: NoteFile[] } {
  if (files.size === 0) return { values, files: [] }
  const named = [...new Set([...namesIn(values)].map(composed))].flatMap(
    (name) => files.get(name) ?? [],
  )
  const written = mapped(values, (text) =>
    renameMedia(text, (name) => (files.has(composed(name)) ? composed(name) : undefined)),
  )
  return { values: written, files: named }
}

async function renamed(
  values: Values,
  files: readonly NoteFile[],
  nameOf: (file: NoteFile) => Promise<string>,
): Promise<Values> {
  const named = namesIn(values)
  const names = new Map<string, string>()
  for (const file of files) if (named.has(file.name)) names.set(file.name, await nameOf(file))
  return names.size === 0
    ? values
    : mapped(values, (text) => renameMedia(text, (name) => names.get(name)))
}

export const keepFiles = (ctx: CommandContext, values: Values, files: readonly NoteFile[] = []) =>
  renamed(
    values,
    files,
    async ({ name, hash, size }) => (await keepMedia(ctx, name, { blobId: hash, size })).name,
  )

export const asKept = (read: ReadTables, values: Values, files: readonly NoteFile[]) =>
  renamed(values, files, async ({ name, hash }) => (await mediaNameFor(read, name, hash)).name)

const SHOWN =
  /\[sound:([^\]]+)\]|<(?:img|audio|video|source|image)\b[^<>]*?\b(?:src|href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]+)/gi

export function imagesShown(noteType: NoteType, values: Values): Set<string> {
  const names = new Set<string>()
  for (const field of noteType.fields) {
    const text = values[field.id]
    if (!text) continue
    for (const [shown] of withoutCode(text, field.format).matchAll(SHOWN))
      for (const name of mediaNamesIn(shown)) names.add(composed(name))
  }
  return names
}
