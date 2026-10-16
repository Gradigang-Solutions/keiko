import {
  sameJson,
  builtInNoteTypeIds,
  fieldFormats,
  fieldNameProblem,
  noteTypeProblem,
  renameTemplateField,
  templateFieldNames,
  type NoteType,
  type NoteTypeSnapshot,
  type NoteTypeTemplate,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, defineQuery, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  allNoteTypes,
  entityId,
  newId,
  noteTypeOf,
  noteTypeSnapshotOf,
  requireNoteType,
} from './lookup.ts'
import { reconcileCards } from './notes.ts'
import { markDeleted, namedId } from './writes.ts'

const fieldName = z
  .string()
  .trim()
  .superRefine((name, ctx) => {
    const problem = fieldNameProblem(name)
    if (problem) ctx.addIssue({ code: 'custom', message: problem })
  })
const templateName = z.string().trim().min(1)
const typeName = z.string().trim().min(1)

const lower = (name: string) => name.trim().toLowerCase()

/** A user note type that can change: built-in ones can't (duplicate one instead). */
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

/** Refuses a note type that can't work (repeated or special names, unknown fields, cloze rules). */
function assertWorks(type: Pick<NoteTypeSnapshot, 'kind' | 'fields' | 'templates'>) {
  const problem = noteTypeProblem(type)
  if (problem) throw new CommandError('failed', problem)
}

/** Writes the change to a user note type's name, lists or styling; false when nothing changes. */
async function update(
  ctx: CommandContext,
  type: NoteType,
  next: Partial<Pick<NoteTypeSnapshot, 'name' | 'fields' | 'templates' | 'css' | 'themeColors'>>,
) {
  assertWorks({ ...type, ...next })
  const changes: typeof next = {}
  for (const key of ['name', 'fields', 'templates', 'css', 'themeColors'] as const) {
    const value = next[key]
    if (value !== undefined && !sameJson(value, type[key])) Object.assign(changes, { [key]: value })
  }
  if (Object.keys(changes).length === 0) return false
  const row = (await ctx.store.get('noteTypes', type.id))!
  await ctx.store.put('noteTypes', { ...row, ...changes })
  return true
}

/** Adds the cards a note type's templates now make for each of its notes (never removes any). */
async function addMissingCards(ctx: CommandContext, typeId: string) {
  const type = (await noteTypeOf(ctx.store, typeId))!
  for (const note of await ctx.store.where('notes', 'noteTypeId', typeId)) {
    if (note.deleted) continue
    await reconcileCards(ctx, note, type, { keep: true })
  }
}

export const noteTypeCreate = defineCommand({
  id: 'noteType.create',
  title: 'New note type',
  schema: z
    .object({
      name: typeName,
      /** Copies this note type's fields, templates and styling. */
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
      /** Chosen by the caller to make retries safe; generated otherwise. */
      noteTypeId: newId.optional(),
    })
    .refine((p) => p.from !== undefined || (p.fields !== undefined && p.templates !== undefined), {
      message: 'Copy a note type (from) or give fields and templates',
    }),
  writes: true,
  ai: 'propose',
  async execute({ name, from, kind, fields, templates, css, noteTypeId: requested }, ctx) {
    const existing = requested ? await ctx.store.get('noteTypes', requested) : undefined
    if (existing && !existing.deleted) return { noteTypeId: existing.id }
    // A note type is identified by its name: creating one that exists returns it. Made on two
    // devices, it's one note type once they sync (its id comes from its name).
    const same = (await allNoteTypes(ctx.store)).find((type) => lower(type.name) === lower(name))
    if (same) return { noteTypeId: same.id }
    const base = from ? noteTypeSnapshotOf(await requireNoteType(ctx.store, from)) : null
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
      ...(base?.themeColors === undefined ? {} : { themeColors: base.themeColors }),
      createdAt: ctx.clock.now(),
    }
    assertWorks(snapshot)
    const noteTypeId =
      requested ??
      (await namedId(ctx, 'noteTypes', lower(name), (type) => lower(type.name) === lower(name)))
    await ctx.store.put('noteTypes', { id: noteTypeId, deleted: false, ...snapshot })
    return { noteTypeId }
  },
})

export const noteTypeRename = defineCommand({
  id: 'noteType.rename',
  title: 'Rename note type',
  schema: z.object({ noteTypeId: entityId, name: typeName }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    if (type.name === name) return
    await assertNameFree(ctx, name, noteTypeId)
    await update(ctx, type, { name })
  },
})

export const noteTypeUpdate = defineCommand({
  id: 'noteType.update',
  title: 'Edit note type',
  schema: z
    .object({
      noteTypeId: entityId,
      css: z.string().optional(),
      /** Changes to templates, each named by its current name. */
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
      /** Whether its cards take the theme's colours over plain white and black (on by default). */
      themeColors: z.boolean().optional(),
    })
    .refine(
      (p) => p.css !== undefined || p.templates !== undefined || p.themeColors !== undefined,
      'Nothing to update',
    ),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, css, templates: edits = [], themeColors }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const templates = type.templates.map((template) => ({ ...template }))
    for (const edit of edits) {
      const template = templates.find((t) => t.id === findTemplate(type, edit.template).id)!
      if (edit.name !== undefined) template.name = edit.name
      if (edit.front !== undefined) template.front = edit.front
      if (edit.back !== undefined) template.back = edit.back
    }
    // A front that now shows a field makes cards for notes that fill it (as in Anki).
    const changes = {
      templates,
      ...(css === undefined ? {} : { css }),
      ...(themeColors === undefined ? {} : { themeColors }),
    }
    if (await update(ctx, type, changes)) {
      await addMissingCards(ctx, noteTypeId)
    }
  },
})

export const noteTypeDelete = defineCommand({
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

export const noteTypeFieldAdd = defineCommand({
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

export const noteTypeFieldRename = defineCommand({
  id: 'noteType.field.rename',
  title: 'Rename field',
  schema: z.object({ noteTypeId: entityId, field: fieldName, name: fieldName }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, field: current, name }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    const field = type.fields.find((f) => lower(f.name) === lower(current))
    // Renaming again: the field already has the new name.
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

export const noteTypeFieldRemove = defineCommand({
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

export const noteTypeTemplateAdd = defineCommand({
  id: 'noteType.template.add',
  title: 'Add card template',
  schema: z.object({
    noteTypeId: entityId,
    name: templateName,
    front: z.string(),
    back: z.string(),
  }),
  writes: true,
  ai: 'propose',
  async execute({ noteTypeId, name, front, back }, ctx) {
    const type = await requireEditable(ctx, noteTypeId)
    if (type.templates.some((t) => lower(t.name) === lower(name))) return
    if (type.kind === 'cloze') {
      throw new CommandError('failed', 'A cloze note type has exactly one template')
    }
    // A new id, never a removed template's (its cards' ids are taken).
    const template = { id: ctx.ids.next(), name, front, back }
    await update(ctx, type, { templates: [...type.templates, template] })
    // Each note whose fields fill the new front gets its card.
    await addMissingCards(ctx, noteTypeId)
  },
})

export const noteTypeTemplateRemove = defineCommand({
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
    // Its cards go; a note left with none goes too.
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

export const noteTypeList = defineQuery({
  id: 'noteType.list',
  title: 'Note types',
  async run(_params, ctx) {
    const counts = new Map<string, number>()
    for (const note of await ctx.store.all('notes')) {
      if (!note.deleted) counts.set(note.noteTypeId, (counts.get(note.noteTypeId) ?? 0) + 1)
    }
    return (await allNoteTypes(ctx.store)).map((type) => ({
      id: type.id,
      name: type.name,
      kind: type.kind,
      builtIn: type.builtIn,
      fields: type.fields.map((f) => f.name),
      templates: type.templates.map((t) => t.name),
      notes: counts.get(type.id) ?? 0,
      themeColors: type.themeColors !== false,
    }))
  },
})

export const noteTypeGet = defineQuery({
  id: 'noteType.get',
  title: 'Note type',
  schema: z.object({ noteTypeId: entityId }),
  async run({ noteTypeId }, ctx) {
    const type = await noteTypeOf(ctx.store, noteTypeId)
    if (!type) throw new CommandError('notFound', `No note type ${noteTypeId}`)
    return type
  },
})
