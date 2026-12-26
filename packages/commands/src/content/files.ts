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
import { CommandError } from '../errors.ts'
import { isTooLong, withoutCode } from './checks.ts'
import { addMedia, hasMedia, mediaName, mediaNamed, permanentName } from './media.ts'

const noteFile = z.object({
  name: mediaName,
  hash: z.string().refine(isFileHash, 'A file id (its SHA-256)'),
  size: z.number().int().min(0),
  sourceName: mediaName.exactOptional(),
})

export type NoteFile = z.output<typeof noteFile>

export const UNREAD_HASH = '0'.repeat(64)

export const noteFiles = z.array(noteFile).optional().meta({ internal: true })

type Values = Record<string, string>

const composed = (name: string) => name.normalize('NFC')

const namesIn = (texts: Iterable<string>) =>
  new Set([...texts].flatMap((text) => [...mediaNamesIn(text)].map(composed)))

const sourceOf = ({ name, sourceName }: NoteFile) => sourceName ?? name

export interface Images {
  readonly sent: readonly NoteFile[]
  isSent(name: string): boolean
  named(name: string): NoteFile | undefined
  find(name: string): NoteFile | undefined
}

export const filesOf = (items: readonly { params: unknown }[]): NoteFile[] =>
  items.flatMap(({ params }) => (params as { files?: NoteFile[] } | null)?.files ?? [])

const byName = (files: readonly NoteFile[]) =>
  new Map(files.map((file) => [composed(file.name), file]))

const bySource = (files: readonly NoteFile[]) =>
  new Map(files.map((file) => [composed(sourceOf(file)), file]))

export function imagesOf(given: readonly NoteFile[], earlier: readonly NoteFile[] = []): Images {
  const sent = given.map(({ name, hash, size }) => {
    const own = permanentName(name, hash)
    return { name: own, hash, size, ...(own === name ? {} : { sourceName: name }) }
  })
  const now = new Map([...byName(sent), ...bySource(sent)])
  const names = new Map([...byName(earlier), ...byName(sent)])
  const sources = bySource(earlier)
  return {
    sent,
    isSent: (name) => now.has(composed(name)),
    named: (name) => names.get(composed(name)),
    find: (name) => {
      const key = composed(name)
      return now.get(key) ?? names.get(key) ?? sources.get(key)
    },
  }
}

export const sentNames = (files: readonly NoteFile[]) => files.map(sourceOf)

export async function withImages(
  read: ReadTables,
  values: Values,
  images: Images,
  shown: Iterable<string> = [],
): Promise<{ values: Values; files: NoteFile[] }> {
  const already = namesIn(shown)
  const files = new Map<string, NoteFile>()
  const renames = new Map<string, string>()
  for (const name of namesIn(Object.values(values))) {
    const keeps = !images.isSent(name) && already.has(name) && (await hasMedia(read, name))
    const file = keeps ? images.named(name) : images.find(name)
    if (!file) continue
    files.set(file.name, file)
    renames.set(name, file.name)
  }
  return {
    values:
      renames.size === 0
        ? values
        : Object.fromEntries(
            Object.entries(values).map(([key, text]) => [
              key,
              renameMedia(text, (name) => renames.get(composed(name))),
            ]),
          ),
    files: [...files.values()],
  }
}

export const filesParam = (files: readonly NoteFile[]) =>
  files.length > 0 ? { files: [...files] } : {}

function* textsIn(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (value && typeof value === 'object')
    for (const entry of Object.values(value)) yield* textsIn(entry)
}

export function carrying<P>(params: P, known: readonly NoteFile[]): P {
  const { files = [], ...rest } = params as { files?: NoteFile[] }
  const own = byName(files)
  const others = byName(known)
  const more = [...namesIn(textsIn(rest))].flatMap((name) =>
    own.has(name) || !others.has(name) ? [] : [others.get(name)!],
  )
  return more.length === 0 ? params : { ...params, files: [...files, ...more] }
}

export async function addFiles(ctx: CommandContext, files: readonly NoteFile[] = []) {
  for (const { name, hash, size, sourceName } of files) {
    const known = await mediaNamed(ctx.store, name)
    if (known && known.blobId !== hash)
      throw new CommandError(
        'failed',
        `Another image in the library is named ${name}: send this one again, or rename it`,
      )
    if (!known) await addMedia(ctx, { name, blobId: hash, size, sourceName })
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
  keptInTemplates?: string[]
}

export const toldImages = ({
  unused = [],
  missing = [],
  kept = [],
}: {
  unused?: string[]
  missing?: string[]
  kept?: string[]
}): ToldImages => ({
  ...(unused.length > 0 ? { unusedImages: unused } : {}),
  ...(missing.length > 0 ? { missingImages: missing } : {}),
  ...(kept.length > 0 ? { keptInTemplates: kept } : {}),
})

const sides = ({ front, back }: NoteTypeTemplate) => [front, back]

export const templateImages = z
  .array(z.object({ template: z.string(), from: z.string(), to: mediaName }))
  .optional()
  .meta({ internal: true })

export type TemplateImage = NonNullable<z.output<typeof templateImages>>[number]

export async function imagesOfTemplates(
  read: ReadTables,
  templates: readonly NoteTypeTemplate[],
  images: Images,
  {
    changed = [],
    before = [],
    replace = () => true,
  }: {
    changed?: readonly NoteTypeTemplate[]
    before?: readonly NoteTypeTemplate[]
    replace?: (file: NoteFile) => boolean
  } = {},
): Promise<{ images: TemplateImage[]; files: NoteFile[]; missing: string[]; kept: string[] }> {
  const files = new Map<string, NoteFile>()
  const found: TemplateImage[] = []
  const missing = new Set<string>()
  const kept = new Set<string>()
  for (const template of templates) {
    const rewritten = changed.some(({ id }) => id === template.id)
    const old = before.find(({ id }) => id === template.id)
    const already = namesIn(old ? sides(old) : [])
    const shown = new Set(sides(template).flatMap(shownIn).map(composed))
    for (const name of namesIn(sides(template))) {
      const row = await mediaNamed(read, name)
      const sent =
        images.sent.find((file) => composed(file.name) === name) ??
        images.sent.findLast((file) =>
          [name, composed(row?.sourceName ?? name)].includes(composed(sourceOf(file))),
        )
      const file = rewritten
        ? (sent ?? (row && already.has(name) ? images.named(name) : images.find(name)))
        : sent
      if (!file) {
        if (rewritten && !row && shown.has(name) && !name.includes('{{')) missing.add(name)
        continue
      }
      if (!rewritten && row && row.name !== file.name && !replace(file)) {
        kept.add(sourceOf(file))
        continue
      }
      files.set(file.name, file)
      if (name !== composed(file.name))
        found.push({ template: template.id, from: name, to: file.name })
    }
  }
  return { images: found, files: [...files.values()], missing: [...missing], kept: [...kept] }
}

export const withTemplateImages = <T extends NoteTypeTemplate>(
  templates: readonly T[],
  images: readonly TemplateImage[] = [],
): T[] =>
  templates.map((template) => {
    const to = new Map(
      images.flatMap((one) => (one.template === template.id ? [[one.from, one.to]] : [])),
    )
    const renamed = (text: string) => renameMedia(text, (name) => to.get(composed(name)))
    return to.size === 0
      ? template
      : { ...template, front: renamed(template.front), back: renamed(template.back) }
  })
