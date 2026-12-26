import {
  isFileHash,
  mediaNamesIn,
  renameMedia,
  type NoteType,
  type NoteTypeTemplate,
  type ReadTables,
} from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { isTooLong, withoutCode } from './checks.ts'
import { hasMedia, isNameMadeFor, keepMedia, mediaName, mediaNameFor } from './media.ts'

const noteFile = z.object({
  name: mediaName,
  hash: z.string().refine(isFileHash, 'A file id (its SHA-256)'),
  size: z.number().int().min(0),
})

export type NoteFile = z.output<typeof noteFile>

export const UNREAD_HASH = '0'.repeat(64)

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

export async function settled(read: ReadTables, values: Values, files: readonly NoteFile[]) {
  const sent = files.filter(({ hash }) => hash !== UNREAD_HASH)
  return {
    values: await asKept(read, values, sent),
    files: await Promise.all(
      files.map(async (file) =>
        file.hash === UNREAD_HASH
          ? file
          : { ...file, name: (await mediaNameFor(read, file.name, file.hash)).name },
      ),
    ),
  }
}

const MAY_SHOW = /<|!\[|\[sound:/i

const SHOWN =
  /\[sound:([^\]]+)\]|<(?:img|audio|video|source|image)\b[^<>]*?\b(?:src|href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]+)/gi

const shownIn = (text: string) =>
  [...text.matchAll(SHOWN)].flatMap(([shown]) => [...mediaNamesIn(shown)])

export function imagesShown(noteType: NoteType, values: Values): Set<string> {
  const names = new Set<string>()
  for (const field of noteType.fields) {
    const text = values[field.id]
    if (!text || isTooLong(text, field.format) || !MAY_SHOW.test(text)) continue
    for (const name of shownIn(withoutCode(text, field.format))) names.add(composed(name))
  }
  return names
}

export interface ToldImages {
  unusedImages?: string[]
  missingImages?: string[]
  renamedImages?: Record<string, string>
  keptInTemplates?: string[]
}

export const toldImages = ({
  unused = [],
  missing = [],
  renamed = {},
  kept = [],
}: {
  unused?: string[]
  missing?: string[]
  renamed?: Record<string, string>
  kept?: string[]
}): ToldImages => ({
  ...(unused.length > 0 ? { unusedImages: unused } : {}),
  ...(missing.length > 0 ? { missingImages: missing } : {}),
  ...(Object.keys(renamed).length > 0 ? { renamedImages: renamed } : {}),
  ...(kept.length > 0 ? { keptInTemplates: kept } : {}),
})

const sidesOf = (templates: readonly NoteTypeTemplate[]): Values =>
  Object.fromEntries(
    templates.flatMap(({ id, front, back }) => [
      [`front ${id}`, front],
      [`back ${id}`, back],
    ]),
  )

export interface TemplateFile {
  file: NoteFile
  shows: 'no' | 'renamed' | 'yes'
  name: string
  taken: boolean
  settled: boolean
}

export async function filesOfTemplates(
  read: ReadTables,
  templates: readonly NoteTypeTemplate[],
  sent: readonly NoteFile[],
): Promise<TemplateFile[]> {
  if (sent.length === 0) return []
  const written = namesIn(sidesOf(templates))
  const names = new Set([...written].map(composed))
  return Promise.all(
    sent.map(async (file) => {
      const { name, held } = await mediaNameFor(read, file.name, file.hash)
      const renamed =
        file.hash === UNREAD_HASH
          ? [...names].some((one) => isNameMadeFor(one, file.name))
          : held && names.has(name)
      return {
        file,
        shows: names.has(file.name) ? 'yes' : renamed ? 'renamed' : 'no',
        name,
        taken: name !== file.name,
        settled: held && written.has(name),
      }
    }),
  )
}

export async function keepTemplateFiles<T extends NoteTypeTemplate>(
  ctx: CommandContext,
  templates: readonly T[],
  sent: readonly NoteFile[] = [],
  changed: readonly NoteTypeTemplate[] = templates,
): Promise<{ templates: T[]; told: ToldImages }> {
  const found = await filesOfTemplates(ctx.store, templates, sent)
  const inChanged = await filesOfTemplates(ctx.store, changed, sent)
  const kept = found.filter(
    ({ shows, taken }, i) => shows === 'yes' && taken && inChanged[i]!.shows === 'no',
  )
  const free = found.filter(({ taken }) => !taken).map(({ file }) => file)
  const written: T[] = []
  for (const template of templates) {
    const own = changed.some(({ id }) => id === template.id) ? sent : free
    const { values, files } = filesNamed(
      sidesOf([template]),
      new Map(own.map((file) => [file.name, file])),
    )
    const after = await keepFiles(ctx, values, files)
    written.push({
      ...template,
      front: after[`front ${template.id}`]!,
      back: after[`back ${template.id}`]!,
    })
  }
  const missing: string[] = []
  for (const { id, front, back } of written) {
    if (!changed.some((one) => one.id === id)) continue
    for (const name of shownIn(`${front}\n${back}`))
      if (!name.includes('{{') && !missing.includes(name) && !(await hasMedia(ctx.store, name)))
        missing.push(name)
  }
  return {
    templates: written,
    told: toldImages({
      unused: found.filter(({ shows }) => shows === 'no').map(({ file }) => file.name),
      missing,
      renamed: renamedOf(found.filter((one) => one.shows !== 'no' && !kept.includes(one))),
      kept: kept.map(({ file }) => file.name),
    }),
  }
}

export const renamedOf = (found: readonly { file: NoteFile; name: string }[]) =>
  Object.fromEntries(
    found
      .filter(({ file, name }) => name !== file.name && file.hash !== UNREAD_HASH)
      .map(({ file, name }) => [file.name, name]),
  )
