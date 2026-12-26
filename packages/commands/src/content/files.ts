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
import { withoutCode } from './checks.ts'
import { addMedia, hasMedia, mediaName, mediaNamed, permanentName } from './media.ts'
import { isTooLong, type Renderer } from './renderer.ts'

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
  readonly unread: readonly string[]
  sentAs(name: string): NoteFile | undefined
  named(name: string): NoteFile | undefined
  find(name: string): NoteFile | undefined
  isPending(name: string): boolean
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
  const pending = byName(earlier)
  const names = new Map([...pending, ...byName(sent)])
  const sources = bySource(earlier)
  return {
    sent,
    unread: [],
    sentAs: (name) => now.get(composed(name)),
    named: (name) => names.get(composed(name)),
    find: (name) => {
      const key = composed(name)
      return now.get(key) ?? names.get(key) ?? sources.get(key)
    },
    isPending: (name) => pending.has(composed(name)),
  }
}

export const readImages = (given: readonly NoteFile[], earlier: readonly NoteFile[]): Images => ({
  ...imagesOf(
    given.filter(({ hash }) => hash !== UNREAD_HASH),
    earlier,
  ),
  unread: given.flatMap(({ name, hash }) => (hash === UNREAD_HASH ? [name] : [])),
})

export const unusedOf = (images: Images, used: ReadonlySet<string>, missing: readonly string[]) => [
  ...images.sent.filter(({ name }) => !used.has(name)).map(sourceOf),
  ...images.unread.filter((name) => !missing.includes(composed(name))),
]

const sourceIn = async (read: ReadTables, images: Images, name: string) =>
  images.named(name)?.sourceName ?? (await mediaNamed(read, name))?.sourceName

type Shown = readonly (readonly string[])[]

interface ShownNames {
  exact: ReadonlySet<string>
  sentAs: ReadonlyMap<string, readonly string[]>
}

async function namesShown(read: ReadTables, images: Images, shown: Shown): Promise<ShownNames[]> {
  const found: ShownNames[] = []
  for (const texts of shown) {
    const exact = new Set<string>()
    const sentAs = new Map<string, string[]>()
    for (const name of namesIn(texts)) {
      if (!images.named(name) && !(await hasMedia(read, name))) continue
      exact.add(name)
      const source = await sourceIn(read, images, name)
      if (source === undefined) continue
      sentAs.set(composed(source), [...(sentAs.get(composed(source)) ?? []), name])
    }
    found.push({ exact, sentAs })
  }
  return found
}

function shownAs(name: string, shown: readonly ShownNames[]): string | undefined {
  for (const { exact, sentAs } of shown) {
    if (exact.has(name)) return name
    const found = sentAs.get(name) ?? []
    if (found.length > 1)
      throw new CommandError(
        'failed',
        `${name} could be any of the images shown here already (${found.join(', ')}): name the one you mean`,
      )
    if (found[0]) return found[0]
  }
  return undefined
}

function leadsTo(
  images: Images,
  name: string,
  shown: readonly ShownNames[],
): { name: string; file?: NoteFile } | null {
  const sent = images.sentAs(name)
  if (sent) return { name: sent.name, file: sent }
  const already = shownAs(name, shown)
  const file = already === undefined ? images.find(name) : images.named(already)
  if (file) return { name: file.name, file }
  return already === undefined ? null : { name: already }
}

export async function withImages(
  read: ReadTables,
  values: Values,
  images: Images,
  shownBy: (key: string) => Shown = () => [],
): Promise<{ values: Values; files: NoteFile[] }> {
  const files = new Map<string, NoteFile>()
  const written: Values = {}
  for (const [key, text] of Object.entries(values)) {
    const renames = new Map<string, string>()
    const names = namesIn([text])
    const shown = names.size > 0 ? await namesShown(read, images, shownBy(key)) : []
    for (const name of names) {
      const found = leadsTo(images, name, shown)
      if (!found) continue
      renames.set(name, found.name)
      if (found.file) files.set(found.name, found.file)
    }
    written[key] =
      renames.size === 0 ? text : renameMedia(text, (name) => renames.get(composed(name)))
  }
  return { values: written, files: [...files.values()] }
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

export async function imagesShown(
  renderer: Renderer,
  noteType: NoteType,
  values: Values,
): Promise<Set<string>> {
  const names = new Set<string>()
  for (const field of noteType.fields) {
    const text = values[field.id]
    if (!text || isTooLong(text, field.format) || !MAY_SHOW.test(text)) continue
    const read = await withoutCode(renderer, text, field.format)
    for (const name of shownIn(read)) names.add(composed(name))
  }
  return names
}

export async function missingOf(
  read: ReadTables,
  images: Images,
  names: Iterable<string>,
): Promise<string[]> {
  const missing: string[] = []
  for (const name of new Set(names))
    if (!name.includes('{{') && !images.named(name) && !(await hasMedia(read, name)))
      missing.push(name)
  return missing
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
  .array(
    z.object({
      template: z.string(),
      from: z.string(),
      sourceName: z.string(),
      to: mediaName,
      replaces: z.boolean(),
    }),
  )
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
  const shown = new Set<string>()
  const kept = new Set<string>()
  const others = before.flatMap(sides)
  for (const template of templates) {
    const rewritten = changed.some(({ id }) => id === template.id)
    const old = before.find(({ id }) => id === template.id)
    const already = rewritten
      ? await namesShown(read, images, [...(old ? [sides(old)] : []), others])
      : []
    const names = namesIn(sides(template))
    const leading = new Set<string>()
    const own: TemplateImage[] = []
    let carries = false
    for (const name of names) {
      const sourceName = composed((await sourceIn(read, images, name)) ?? name)
      const sent = images.sentAs(name) ?? images.sentAs(sourceName)
      const to = sent
        ? { name: sent.name, file: sent }
        : rewritten
          ? leadsTo(images, name, already)
          : null
      if (!to) continue
      const other = name !== composed(to.name)
      if (!rewritten && !other && changed.length > 0) continue
      if (!rewritten && other && (await hasMedia(read, name)) && !replace(to.file!)) {
        kept.add(sourceOf(to.file!))
        continue
      }
      leading.add(name)
      own.push({
        template: template.id,
        from: name,
        sourceName,
        to: to.name,
        replaces: sent !== undefined && (rewritten || replace(sent)),
      })
      if (!to.file) continue
      files.set(to.name, to.file)
      carries = true
    }
    found.push(...own.filter(({ from, to }) => carries || from !== composed(to)))
    if (rewritten)
      for (const name of sides(template).flatMap(shownIn).map(composed))
        if (!leading.has(name)) shown.add(name)
  }
  return {
    images: found,
    files: [...files.values()],
    missing: await missingOf(read, images, shown),
    kept: [...kept],
  }
}

export type SentNames = ReadonlyMap<string, ReadonlyMap<string, string>>

export async function sentNamesIn(
  read: ReadTables,
  templates: readonly NoteTypeTemplate[],
): Promise<SentNames> {
  const all = new Map<string, Map<string, string>>()
  for (const template of templates) {
    const found = new Map<string, string>()
    const twice = new Set<string>()
    for (const name of namesIn(sides(template))) {
      const source = (await mediaNamed(read, name))?.sourceName
      if (source === undefined) continue
      if (found.has(composed(source))) twice.add(composed(source))
      found.set(composed(source), name)
    }
    for (const source of twice) found.delete(source)
    all.set(template.id, found)
  }
  return all
}

export const byTheirNames = (text: string, sentAs: ReadonlyMap<string, string> | undefined) =>
  sentAs?.size ? renameMedia(text, (name) => sentAs.get(composed(name))) : text

export async function withTemplateImages<T extends NoteTypeTemplate>(
  read: ReadTables,
  templates: readonly T[],
  images: readonly TemplateImage[] = [],
): Promise<T[]> {
  const written: T[] = []
  for (const template of templates) {
    const own = images.filter((image) => image.template === template.id)
    const to = new Map<string, string>()
    for (const name of own.length > 0 ? namesIn(sides(template)) : []) {
      const source = composed((await mediaNamed(read, name))?.sourceName ?? name)
      const exact = own.find(({ from }) => from === name)
      const image = exact ?? own.find(({ sourceName }) => sourceName === source)
      if (image && (exact || image.replaces || !(await hasMedia(read, name))))
        to.set(name, image.to)
    }
    const renamed = (text: string) => renameMedia(text, (name) => to.get(composed(name)))
    written.push(
      to.size === 0
        ? template
        : { ...template, front: renamed(template.front), back: renamed(template.back) },
    )
  }
  return written
}
