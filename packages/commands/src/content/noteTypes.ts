import {
  sameJson,
  builtInNoteTypeIds,
  colorsOf,
  fieldFormats,
  fieldNameProblem,
  noteTypeProblem,
  renameTemplateField,
  templateFieldNames,
  type NoteType,
  type NoteTypeColors,
  type NoteTypeSnapshot,
  type NoteTypeTemplate,
} from '@keiko/core'
import { z } from 'zod'
import { editedTexts, type TextEdit } from './textEdits.ts'
import { defineCommand, defineQuery, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  addFiles,
  byTheirNames,
  filesParam,
  imagesOfTemplates,
  noteFiles,
  sentNamesIn,
  templateImages,
  toldImages,
  unusedOf,
  withTemplateImages,
  type Images,
  type SentNames,
} from './files.ts'
import {
  allNoteTypes,
  entityId,
  newId,
  noteTypeOf,
  noteTypeSnapshotOf,
  requireNoteType,
} from './lookup.ts'
import type { Renderer } from './renderer.ts'
import { reconcileCards } from './notes.ts'
import { markDeleted, namedId } from './writes.ts'
import { TEMPLATE_REFERENCE } from './templateReference.ts'

const fieldName = z
  .string()
  .trim()
  .superRefine((name, ctx) => {
    const problem = fieldNameProblem(name)
    if (problem) ctx.addIssue({ code: 'custom', message: problem })
  })
const templateName = z.string().trim().min(1)
const typeName = z.string().trim().min(1)

const colorChoices = z
  .object({
    paper: z
      .boolean()
      .optional()
      .describe("Plain light backgrounds give way to the theme's; false keeps them."),
    text: z
      .boolean()
      .optional()
      .describe('Text colours are fitted to read on the theme; false keeps them.'),
    drawings: z
      .boolean()
      .optional()
      .describe(
        'Images drawn on white turn light on dark on a dark theme; false shows them as they are.',
      ),
  })
  .describe("How cards meet the app's theme, each on by default.")

const autoplayChoice = z
  .boolean()
  .describe('False: sounds never play on their own. True, the default: as each device is set.')

const lower = (name: string) => name.trim().toLowerCase()

async function requireEditable(ctx: CommandContext, id: string): Promise<NoteType> {
  if (builtInNoteTypeIds.has(id)) {
    throw new CommandError('failed', 'Built-in note types can’t change: duplicate one instead')
  }
  return requireNoteType(ctx.store, id)
}

async function assertNameFree(ctx: CommandContext, name: string, exceptId?: string) {
  const taken = (await allNoteTypes(ctx.store)).some(
    (type) => type.id !== exceptId && lower(type.name) === lower(name),
  )
  if (taken) throw new CommandError('failed', `A note type named "${name}" already exists`)
}

function findTemplate(type: NoteType, name: string): NoteTypeTemplate {
  const template = type.templates.find((t) => lower(t.name) === lower(name))
  if (!template) throw new CommandError('notFound', `${type.name} has no template "${name}"`)
  return template
}

function assertWorks(type: Pick<NoteTypeSnapshot, 'kind' | 'fields' | 'templates'>) {
  const problem = noteTypeProblem(type)
  if (problem) throw new CommandError('failed', problem)
}

async function update(
  ctx: CommandContext,
  type: NoteType,
  next: Partial<
    Pick<NoteTypeSnapshot, 'name' | 'fields' | 'templates' | 'css' | 'colors' | 'autoplay'>
  >,
  imagesOnly = false,
) {
  if (!imagesOnly) assertWorks({ ...type, ...next })
  const changes: typeof next = {}
  for (const key of ['name', 'fields', 'templates', 'css', 'colors', 'autoplay'] as const) {
    const value = next[key]
    // Autoplay is on unless false: true where nothing was set changes nothing.
    const current = key === 'autoplay' ? type.autoplay !== false : type[key]
    if (value !== undefined && !sameJson(value, current)) Object.assign(changes, { [key]: value })
  }
  if (Object.keys(changes).length === 0) return false
  const row = (await ctx.store.get('noteTypes', type.id))!
  await ctx.store.put('noteTypes', { ...row, ...changes })
  return true
}

// Never removes any.
async function addMissingCards(ctx: CommandContext, typeId: string) {
  const type = (await noteTypeOf(ctx.store, typeId))!
  for (const note of await ctx.store.where('notes', 'noteTypeId', typeId)) {
    if (note.deleted) continue
    await reconcileCards(ctx, note, type, { keep: true })
  }
}

const withColors = (
  current: NoteTypeColors | undefined,
  chosen: z.output<typeof colorChoices>,
): NoteTypeColors => ({
  ...current,
  ...(Object.fromEntries(
    Object.entries(chosen).filter(([, on]) => on !== undefined),
  ) as NoteTypeColors),
})

const noteTypeCreate = defineCommand({
  id: 'noteType.create',
  title: 'New note type',
  schema: z
    .object({
      name: typeName,
      from: entityId.optional(),
      kind: z.enum(['normal', 'cloze']).optional(),
      fields: z
        .array(z.object({ name: fieldName, format: z.enum(fieldFormats).optional() }))
        .min(1)
        .optional(),
      templates: z
        .array(z.object({ name: templateName, front: z.string(), back: z.string() }))
        .min(1)
        .optional(),
      css: z.string().optional(),
      colors: colorChoices.optional(),
      autoplay: autoplayChoice.optional(),
      noteTypeId: newId.optional(),
      files: noteFiles,
    })
    .refine((p) => p.from !== undefined || (p.fields !== undefined && p.templates !== undefined), {
      message: 'Copy a note type (from) or give fields and templates',
    })
    .describe(TEMPLATE_REFERENCE),
  writes: true,
  ai: 'propose',
  looks: true,
  impact: { kind: 'create', creates: 'noteTypes' },
  async freeze(params, ctx, images) {
    if (await existingType(ctx, params)) {
      const unused = unusedOf(images, new Set(), [])
      return {
        params,
        told: { ...(unused.length > 0 ? { alreadyExists: true } : {}), ...toldImages({ unused }) },
      }
    }
    const base = params.from ? (await requireNoteType(ctx.store, params.from)).templates : []
    const texts = ({ name, front, back }: Pick<NoteTypeTemplate, 'name' | 'front' | 'back'>) => ({
      name,
      front,
      back,
    })
    const given = (params.templates ?? base).map((one, i) => ({ id: `${i}`, ...texts(one) }))
    const found = await imagesOfTemplates(ctx.store, given, images, {
      changed: given,
      before: base,
    })
    const templates = (await withTemplateImages(ctx.store, given, found.images)).map(texts)
    return {
      params: {
        ...params,
        ...(params.templates || found.images.length > 0 ? { templates } : {}),
        ...filesParam(found.files),
      },
      told: toldFrom(images, found),
    }
  },
  async execute(
    { name, from, kind, fields, templates, css, noteTypeId: requested, files = [], ...chosen },
    ctx,
  ) {
    const existing = await existingType(ctx, { name, noteTypeId: requested })
    if (existing) return { noteTypeId: existing.id }
    const base = from ? noteTypeSnapshotOf(await requireNoteType(ctx.store, from)) : null
    const colors = chosen.colors ? withColors(base?.colors, chosen.colors) : base?.colors
    const autoplay = chosen.autoplay ?? base?.autoplay
    const snapshot: NoteTypeSnapshot = {
      name,
      kind: kind ?? base?.kind ?? 'normal',
      fields:
        fields?.map((field, i) => ({
          id: `f${i + 1}`,
          name: field.name,
          format: field.format ?? 'markdown',
        })) ?? base!.fields,
      templates:
        templates?.map((template, i) => ({ id: `t${i + 1}`, ...template })) ?? base!.templates,
      css: css ?? base?.css ?? '',
      ...(colors ? { colors } : {}),
      ...(autoplay === undefined ? {} : { autoplay }),
      createdAt: ctx.clock.now(),
    }
    assertWorks(snapshot)
    await addFiles(ctx, files)
    const noteTypeId =
      requested ??
      (await namedId(ctx, 'noteTypes', lower(name), (type) => lower(type.name) === lower(name)))
    await ctx.store.put('noteTypes', {
      id: noteTypeId,
      deleted: false,
      ...snapshot,
    })
    return { noteTypeId }
  },
})

const noteTypeRename = defineCommand({
  id: 'noteType.rename',
  title: 'Rename note type',
  schema: z.object({ noteTypeId: entityId, name: typeName }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rename' },
  async execute({ noteTypeId, name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    if (type.name === name) return
    await assertNameFree(ctx, name, noteTypeId)
    await update(ctx, type, { name })
  },
})

async function existingType(
  { store }: CommandContext,
  { name, noteTypeId }: { name: string; noteTypeId?: string | undefined },
) {
  const known = noteTypeId ? await store.get('noteTypes', noteTypeId) : undefined
  if (known && !known.deleted) return known
  // Identified by name, so the same note type made on two devices is one once they sync.
  return (await allNoteTypes(store)).find((type) => lower(type.name) === lower(name))
}

function toldFrom(images: Images, found: Awaited<ReturnType<typeof imagesOfTemplates>>) {
  const { files, missing, kept } = found
  const unused = unusedOf(images, new Set(files.map((file) => file.name)), missing)
  return toldImages({ unused: unused.filter((name) => !kept.includes(name)), missing, kept })
}

interface TypeTexts {
  css?: string | undefined
  templates?:
    | {
        template: string
        name?: string | undefined
        front?: string | undefined
        back?: string | undefined
      }[]
    | undefined
  edits?: (TextEdit & { template?: string | undefined })[] | undefined
}

function withEdits<P extends TypeTexts>(
  type: NoteType,
  params: P,
  sentAs: SentNames,
): Omit<P, 'edits'> {
  const { edits = [], ...rest } = params
  let { css } = params
  const templates = (params.templates ?? []).map((change) => ({ ...change }))
  for (const { template, ...edit } of edits) {
    if (template === undefined) {
      css = editedTexts([css ?? type.css], edit, 'the css')[0]!
      continue
    }
    const { id, name, front, back } = findTemplate(type, template)
    let change = templates.find((one) => findTemplate(type, one.template).id === id)
    const was = [change?.front ?? front, change?.back ?? back]
    const find = was.some((text) => text.includes(edit.find))
      ? edit.find
      : byTheirNames(edit.find, sentAs.get(id))
    const replace = find === edit.find ? edit.replace : byTheirNames(edit.replace, sentAs.get(id))
    const is = editedTexts(was, { find, replace }, `the template ${name}`)
    if (!change) templates.push((change = { template }))
    if (is[0] !== was[0]) change.front = is[0]!
    if (is[1] !== was[1]) change.back = is[1]!
  }
  return {
    ...rest,
    ...(css === undefined ? {} : { css }),
    ...(templates.length > 0 ? { templates } : {}),
  }
}

function withTexts(type: NoteType, changes: TypeTexts['templates'] = []) {
  const edited = type.templates.map((template) => ({ ...template }))
  for (const change of changes) {
    const template = edited.find((t) => t.id === findTemplate(type, change.template).id)!
    if (change.name !== undefined) template.name = change.name
    if (change.front !== undefined) template.front = change.front
    if (change.back !== undefined) template.back = change.back
  }
  const rewritten = edited.filter(
    (t, i) => t.front !== type.templates[i]!.front || t.back !== type.templates[i]!.back,
  )
  return { edited, rewritten }
}

const noteTypeUpdate = defineCommand({
  id: 'noteType.update',
  title: 'Edit note type',
  schema: z
    .object({
      noteTypeId: entityId,
      css: z.string().optional(),
      templates: z
        .array(
          z.object({
            template: templateName,
            name: templateName.optional(),
            front: z.string().optional(),
            back: z.string().optional(),
          }),
        )
        .optional(),
      edits: z
        .array(
          z.object({
            template: templateName
              .optional()
              .describe('The template whose front or back holds the text; without it, the css.'),
            find: z.string().min(1),
            replace: z.string(),
          }),
        )
        .min(1)
        .optional()
        .describe(
          'Small changes, without sending the css or a side whole: each text to find, which is there once, and what takes its place.',
        ),
      colors: colorChoices.optional(),
      autoplay: autoplayChoice.optional(),
      files: noteFiles,
      images: templateImages,
    })
    .refine(
      (p) =>
        p.css !== undefined ||
        p.edits !== undefined ||
        p.templates !== undefined ||
        p.colors !== undefined ||
        p.autoplay !== undefined ||
        p.files !== undefined,
      'Nothing to update',
    )
    .describe("noteType_create's description says what templates can use."),
  writes: true,
  ai: 'propose',
  looks: true,
  async freeze(params, ctx, images) {
    const type = await requireEditable(ctx, params.noteTypeId)
    const sentAs = await sentNamesIn(ctx.store, type.templates)
    const { edited, rewritten } = withTexts(type, withEdits(type, params, sentAs).templates)
    const found = await imagesOfTemplates(ctx.store, edited, images, {
      changed: rewritten,
      before: type.templates,
      replace: () => rewritten.length === 0,
    })
    const told = toldFrom(images, found)
    const { noteTypeId: _, files: __, images: ___, ...changes } = params
    if (Object.keys(changes).length === 0 && found.files.length === 0)
      throw new CommandError(
        'failed',
        `No template shows ${(told.unusedImages ?? told.keptInTemplates ?? []).join(', ')}`,
      )
    return {
      params: {
        ...params,
        ...filesParam(found.files),
        ...(found.images.length > 0 ? { images: found.images } : {}),
      },
      told,
    }
  },
  async execute({ noteTypeId, ...given }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    await addFiles(ctx, given.files)
    const sentAs = await sentNamesIn(ctx.store, type.templates)
    const { css, templates: edits = [], colors, autoplay } = withEdits(type, given, sentAs)
    const templates = await withTemplateImages(
      ctx.store,
      withTexts(type, edits).edited,
      given.images,
    )
    const imagesOnly =
      css === undefined && edits.length === 0 && colors === undefined && autoplay === undefined
    const changes = {
      templates,
      ...(css === undefined ? {} : { css }),
      ...(colors === undefined ? {} : { colors: withColors(type.colors, colors) }),
      ...(autoplay === undefined ? {} : { autoplay }),
    }
    const looks = new Set(
      templates
        .filter(
          (t, i) => t.front !== type.templates[i]!.front || t.back !== type.templates[i]!.back,
        )
        .map((t) => t.id),
    )
    // A cloze type's cards all share its one template.
    const allLook =
      (css !== undefined && css !== type.css) || (type.kind === 'cloze' && looks.size > 0)
    if (!(await update(ctx, type, changes, imagesOnly))) return { restyled: 0 }
    const restyled =
      allLook || looks.size > 0 ? await countCards(ctx, type.id, allLook ? null : looks) : 0
    // A front that now shows a field makes cards for notes that fill it (as in Anki).
    if (!sameJson(templates, type.templates)) await addMissingCards(ctx, noteTypeId)
    return { restyled }
  },
})

/** Live cards of a note type, of these templates only when given. */
async function countCards(ctx: CommandContext, typeId: string, slots: Set<string> | null) {
  let count = 0
  for (const note of await ctx.store.where('notes', 'noteTypeId', typeId)) {
    if (note.deleted) continue
    for (const card of await ctx.store.where('cards', 'noteId', note.id)) {
      if (!card.deleted && (!slots || slots.has(card.slot))) count++
    }
  }
  return count
}

const noteTypeDelete = defineCommand({
  id: 'noteType.delete',
  title: 'Delete note type',
  schema: z.object({ noteTypeId: entityId }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ noteTypeId }, ctx) {
    if (builtInNoteTypeIds.has(noteTypeId)) {
      throw new CommandError('failed', 'Built-in note types can’t be deleted')
    }
    const row = await ctx.store.get('noteTypes', noteTypeId)
    if (!row) throw new CommandError('notFound', `No note type ${noteTypeId}`)
    if (row.deleted) return
    const used = (await ctx.store.where('notes', 'noteTypeId', noteTypeId)).some((n) => !n.deleted)
    if (used) throw new CommandError('failed', `${row.name} has notes: delete or retype them first`)
    await markDeleted(ctx.store, 'noteTypes', row)
  },
})

const noteTypeUnusedDelete = defineCommand({
  id: 'noteType.unused.delete',
  title: 'Remove unused note types',
  schema: z.object({ noteTypeIds: z.array(entityId).min(1) }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ noteTypeIds }, ctx) {
    const ids = noteTypeIds.filter((id) => !builtInNoteTypeIds.has(id))
    const rows = await ctx.store.getMany('noteTypes', ids)
    const notes = await ctx.store.whereMany('notes', 'noteTypeId', ids)
    let removed = 0
    for (const [i, row] of rows.entries()) {
      if (!row || row.deleted || notes[i]!.some((note) => !note.deleted)) continue
      await markDeleted(ctx.store, 'noteTypes', row)
      removed++
    }
    return { removed }
  },
})

const noteTypeFieldAdd = defineCommand({
  id: 'noteType.field.add',
  title: 'Add field',
  schema: z.object({
    noteTypeId: entityId,
    name: fieldName,
    format: z.enum(fieldFormats).optional(),
  }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, name, format }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    if (type.fields.some((f) => lower(f.name) === lower(name))) return
    // A new id, never a removed field's (notes keep removed fields' values).
    const field = { id: ctx.ids.next(), name, format: format ?? 'markdown' }
    await update(ctx, type, { fields: [...type.fields, field] })
  },
})

const noteTypeFieldRename = defineCommand({
  id: 'noteType.field.rename',
  title: 'Rename field',
  schema: z.object({ noteTypeId: entityId, field: fieldName, name: fieldName }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, field: current, name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const field = type.fields.find((f) => lower(f.name) === lower(current))
    if (!field && type.fields.some((f) => f.name === name)) return
    if (!field) throw new CommandError('notFound', `${type.name} has no field "${current}"`)
    if (field.name === name) return
    if (type.fields.some((f) => f.id !== field.id && lower(f.name) === lower(name))) {
      throw new CommandError('failed', `${type.name} already has a field "${name}"`)
    }
    // Notes keep values by field id: only the templates that name it change.
    await update(ctx, type, {
      fields: type.fields.map((f) => (f.id === field.id ? { ...f, name } : f)),
      templates: type.templates.map((t) => ({
        ...t,
        front: renameTemplateField(t.front, field.name, name),
        back: renameTemplateField(t.back, field.name, name),
      })),
    })
  },
})

const noteTypeFieldMove = defineCommand({
  id: 'noteType.field.move',
  title: 'Move field',
  // Where a note's fields show in the editor and Browse; nothing a card shows changes.
  schema: z.object({ noteTypeId: entityId, field: fieldName, index: z.number().int().min(0) }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, field: name, index }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const field = type.fields.find((f) => lower(f.name) === lower(name))
    if (!field) throw new CommandError('notFound', `${type.name} has no field "${name}"`)
    const rest = type.fields.filter((f) => f.id !== field.id)
    const at = Math.min(index, rest.length)
    await update(ctx, type, { fields: [...rest.slice(0, at), field, ...rest.slice(at)] })
  },
})

const noteTypeFieldRemove = defineCommand({
  id: 'noteType.field.remove',
  title: 'Remove field',
  schema: z.object({ noteTypeId: entityId, field: fieldName }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ noteTypeId, field: name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const field = type.fields.find((f) => lower(f.name) === lower(name))
    if (!field) return
    if (type.fields.length === 1) throw new CommandError('failed', 'A note type needs a field')
    const used = type.templates.filter((t) =>
      [...templateFieldNames(t.front), ...templateFieldNames(t.back)].includes(field.name),
    )
    if (used.length > 0) {
      throw new CommandError(
        'failed',
        `Remove "${field.name}" from the ${used.map((t) => t.name).join(', ')} template first`,
      )
    }
    // Notes keep the values under the field's id, unread: undoing brings them back.
    await update(ctx, type, { fields: type.fields.filter((f) => f.id !== field.id) })
  },
})

const noteTypeTemplateAdd = defineCommand({
  id: 'noteType.template.add',
  title: 'Add card template',
  schema: z
    .object({
      noteTypeId: entityId,
      name: templateName,
      front: z.string(),
      back: z.string(),
      templateId: newId.optional().meta({ internal: true }),
      files: noteFiles,
    })
    .describe("noteType_create's description says what templates can use."),
  writes: true,
  ai: 'propose',
  looks: true,
  async freeze(params, ctx, images) {
    const type = await requireEditable(ctx, params.noteTypeId)
    const { name, front, back } = params
    if (type.templates.some((t) => lower(t.name) === lower(name)))
      return { params, told: toldImages({ unused: unusedOf(images, new Set(), []) }) }
    const given = [{ id: name, name, front, back }]
    const found = await imagesOfTemplates(ctx.store, given, images, {
      changed: given,
      before: type.templates,
    })
    const written = (await withTemplateImages(ctx.store, given, found.images))[0]!
    return {
      params: {
        ...params,
        templateId: params.templateId ?? ctx.ids.next(),
        front: written.front,
        back: written.back,
        ...filesParam(found.files),
      },
      told: toldFrom(images, found),
    }
  },
  async execute({ noteTypeId, templateId, name, front, back, files }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    await addFiles(ctx, files)
    if (type.templates.some((t) => lower(t.name) === lower(name))) return
    if (type.kind === 'cloze') {
      throw new CommandError('failed', 'A cloze note type has exactly one template')
    }
    // A new id, never a removed template's (its cards' ids are taken).
    const template = { id: templateId ?? ctx.ids.next(), name, front, back }
    await update(ctx, type, { templates: [...type.templates, template] })
    await addMissingCards(ctx, noteTypeId)
  },
})

const noteTypeTemplateRemove = defineCommand({
  id: 'noteType.template.remove',
  title: 'Remove card template',
  schema: z.object({ noteTypeId: entityId, template: templateName }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ noteTypeId, template: name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const template = type.templates.find((t) => lower(t.name) === lower(name))
    if (!template) return
    if (type.templates.length === 1) {
      throw new CommandError('failed', 'A note type needs a card template')
    }
    for (const note of await ctx.store.where('notes', 'noteTypeId', noteTypeId)) {
      if (note.deleted) continue
      const cards = (await ctx.store.where('cards', 'noteId', note.id)).filter((c) => !c.deleted)
      const going = cards.filter((c) => c.slot === template.id)
      for (const card of going) await markDeleted(ctx.store, 'cards', card)
      if (going.length > 0 && going.length === cards.length) {
        await markDeleted(ctx.store, 'notes', note)
      }
    }
    await update(ctx, type, { templates: type.templates.filter((t) => t.id !== template.id) })
  },
})

const noteTypeList = defineQuery({
  id: 'noteType.list',
  title: 'Note types',
  async run(_params, ctx) {
    const counts = new Map<string, number>()
    const imported = new Set<string>()
    for (const note of await ctx.store.all('notes')) {
      if (note.deleted) continue
      counts.set(note.noteTypeId, (counts.get(note.noteTypeId) ?? 0) + 1)
      if (note.importId) imported.add(note.noteTypeId)
    }
    return (await allNoteTypes(ctx.store)).map((type) => ({
      id: type.id,
      name: type.name,
      kind: type.kind,
      builtIn: type.builtIn,
      fields: type.fields.map((f) => f.name),
      templates: type.templates.map((t) => t.name),
      notes: counts.get(type.id) ?? 0,
      imported: imported.has(type.id),
      colors: colorsOf(type),
    }))
  },
})

const noteTypeGet = defineQuery({
  id: 'noteType.get',
  title: 'Note type',
  schema: z.object({ noteTypeId: entityId }),
  async run({ noteTypeId }, ctx) {
    const type = await noteTypeOf(ctx.store, noteTypeId)
    if (!type) throw new CommandError('notFound', `No note type ${noteTypeId}`)
    let notes = 0
    const cards: Record<string, number> = {}
    for (const note of await ctx.store.where('notes', 'noteTypeId', noteTypeId)) {
      if (note.deleted) continue
      notes++
      for (const card of await ctx.store.where('cards', 'noteId', note.id)) {
        if (card.deleted) continue
        const slot = type.kind === 'cloze' ? 'cloze' : card.slot
        cards[slot] = (cards[slot] ?? 0) + 1
      }
    }
    return { ...type, notes, cards }
  },
  // As written, for an edit (`noteType.update`) to start from.
  forAi: (type) => ({
    id: type.id,
    name: type.name,
    kind: type.kind,
    builtIn: type.builtIn,
    fields: type.fields.map(({ name, format }) => ({ name, format })),
    templates: type.templates.map(({ name, front, back }) => ({ name, front, back })),
    css: type.css,
    colors: colorsOf(type),
    autoplay: type.autoplay !== false,
    notes: type.notes,
    cards: Object.fromEntries(
      Object.entries(type.cards).map(([slot, n]) => [
        type.templates.find((t) => t.id === slot)?.name ?? slot,
        n,
      ]),
    ),
  }),
})

async function noteLine(renderer: Renderer, fields: Record<string, string>, type: NoteType) {
  const texts: string[] = []
  for (const field of type.fields)
    texts.push((await renderer.plain(fields[field.id] ?? '', field.format)).replaceAll('\n', ' '))
  return texts.filter(Boolean).join(' · ')
}

const noteTypeCardList = defineQuery({
  id: 'noteType.card.list',
  title: 'Cards of a note type',
  // Reading stops once `limit` cards are found: a large type isn't read whole for a page.
  schema: z.object({
    noteTypeId: entityId,
    query: z.string().max(200).optional(),
    slot: z.string().min(1).max(100).optional(),
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  ai: 'never',
  async run({ noteTypeId, query = '', slot, offset = 0, limit = 20 }, ctx) {
    const type = await noteTypeOf(ctx.store, noteTypeId)
    if (!type) throw new CommandError('notFound', `No note type ${noteTypeId}`)
    const wanted = query.trim().toLowerCase()
    const notes = (await ctx.store.where('notes', 'noteTypeId', noteTypeId))
      .filter((note) => !note.deleted)
      .toSorted((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    const found: {
      cardId: string
      slot: string
      template: string
      label: string
      index: number
    }[] = []
    let index = offset
    let more = false
    for (; index < notes.length; index++) {
      if (found.length === limit) {
        more = true
        break
      }
      const note = notes[index]!
      const label = await noteLine(ctx.renderer, note.fields, type)
      if (wanted && !label.toLowerCase().includes(wanted)) continue
      const cards = (await ctx.store.where('cards', 'noteId', note.id))
        .filter((card) => !card.deleted && (!slot || type.kind === 'cloze' || card.slot === slot))
        .toSorted((a, b) => a.slot.localeCompare(b.slot))
      if (cards.length > limit - found.length) more = true
      for (const card of cards.slice(0, limit - found.length)) {
        const template =
          type.kind === 'cloze'
            ? card.slot.toUpperCase()
            : (type.templates.find((t) => t.id === card.slot)?.name ?? '')
        found.push({ cardId: card.id, slot: card.slot, template, label, index })
      }
    }
    return { cards: found, more }
  },
})

export const commands = [
  noteTypeCreate,
  noteTypeRename,
  noteTypeUpdate,
  noteTypeDelete,
  noteTypeUnusedDelete,
  noteTypeFieldAdd,
  noteTypeFieldRename,
  noteTypeFieldMove,
  noteTypeFieldRemove,
  noteTypeTemplateAdd,
  noteTypeTemplateRemove,
] as const

export const queries = [noteTypeList, noteTypeGet, noteTypeCardList] as const
