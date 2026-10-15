import { presetSettingsPatch, type PresetRow, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import { settingsChanges, unsetStudySettings } from './decks.ts'
import { entityId, newId } from './lookup.ts'

const presetName = z.string().trim().min(1).max(100)
const lower = (name: string) => name.toLowerCase()

async function requirePreset(ctx: { store: ReadTables }, id: string): Promise<PresetRow> {
  const preset = await ctx.store.get('presets', id)
  if (!preset || preset.deleted) throw new CommandError('notFound', `No preset ${id}`)
  return preset
}

async function livePresets(ctx: { store: ReadTables }): Promise<PresetRow[]> {
  return (await ctx.store.all('presets')).filter((preset) => !preset.deleted)
}

const presetSnapshotOf = ({ id: _id, deleted: _deleted, ...preset }: PresetRow) => preset

export const presetCreate = defineCommand({
  id: 'preset.create',
  title: 'New preset',
  schema: presetSettingsPatch.extend({
    name: presetName,
    /** Chosen by the caller to make retries safe; generated otherwise. */
    presetId: newId.optional(),
  }),
  flags: ['S', 'U', 'P'],
  async execute({ name, presetId: requested, ...settings }, ctx) {
    const existing = requested ? await ctx.store.get('presets', requested) : undefined
    // The caller's own id: a retry, whatever was changed since.
    if (existing && !existing.deleted) return { presetId: existing.id }
    // A preset is identified by its name: creating one that exists with the same settings (the
    // same preset made on two devices) returns it. With other settings it's refused, never an
    // edit: a "new preset" mustn't change what a shared preset does (on sync, the second device's
    // create becomes a conflict to resolve).
    const same = (await livePresets(ctx)).find((preset) => lower(preset.name) === lower(name))
    if (same) {
      if (settingsChanges(same.settings, settings)) {
        throw new CommandError(
          'failed',
          `A preset named "${same.name}" already exists with other settings`,
        )
      }
      return { presetId: same.id }
    }
    const presetId = requested ?? ctx.ids.next('preset')
    const changes = settingsChanges(unsetStudySettings(), settings)
    await ctx.store.emit('PresetCreated', presetId, {
      preset: {
        name,
        settings: { ...unsetStudySettings(), ...changes?.settings },
        createdAt: ctx.clock.now(),
      },
    })
    return { presetId }
  },
  undo: undoByRevert,
})

export const presetRename = defineCommand({
  id: 'preset.rename',
  title: 'Rename preset',
  schema: z.object({ presetId: entityId, name: presetName }),
  flags: ['S', 'U', 'P'],
  async execute({ presetId, name }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    if (preset.name === name) return
    const taken = (await livePresets(ctx)).some(
      (other) => other.id !== presetId && lower(other.name) === lower(name),
    )
    if (taken) throw new CommandError('failed', `A preset named "${name}" already exists`)
    await ctx.store.emit('PresetRenamed', presetId, { name, previous: preset.name })
  },
  undo: undoByRevert,
})

export const presetUpdate = defineCommand({
  id: 'preset.update',
  title: 'Edit preset',
  schema: presetSettingsPatch
    .extend({ presetId: entityId })
    .refine((p) => Object.keys(p).length > 1, 'Nothing to update'),
  flags: ['S', 'U', 'P'],
  async execute({ presetId, ...patch }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    const changes = settingsChanges(preset.settings, patch)
    if (changes) await ctx.store.emit('PresetSettingsUpdated', presetId, changes)
  },
  async reschedules({ presetId, ...patch }, read) {
    const preset = await read.get('presets', presetId)
    if (!preset) return {}
    const changes = settingsChanges(preset.settings, patch)
    return { presets: [{ ...preset, settings: { ...preset.settings, ...changes?.settings } }] }
  },
  undo: undoByRevert,
})

export const presetDelete = defineCommand({
  id: 'preset.delete',
  title: 'Delete preset',
  schema: z.object({ presetId: entityId }),
  flags: ['S', 'U', 'D'],
  async execute({ presetId }, ctx) {
    const preset = await ctx.store.get('presets', presetId)
    if (!preset) throw new CommandError('notFound', `No preset ${presetId}`)
    if (preset.deleted) return
    // Decks using it fall back as if they had none; undo gives it back to them.
    await ctx.store.emit('PresetDeleted', presetId, { preset: presetSnapshotOf(preset) })
  },
  undo: undoByRevert,
})

export const presetList = defineQuery({
  id: 'preset.list',
  title: 'Presets',
  async run(_params, ctx) {
    const decks = (await ctx.store.all('decks')).filter((deck) => !deck.deleted)
    return (await livePresets(ctx)).map((preset) => ({
      id: preset.id,
      name: preset.name,
      decks: decks.filter((deck) => deck.presetId === preset.id).length,
    }))
  },
})

export const presetGet = defineQuery({
  id: 'preset.get',
  title: 'Preset',
  schema: z.object({ presetId: entityId }),
  async run({ presetId }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    const decks = (await ctx.store.all('decks')).filter(
      (deck) => !deck.deleted && deck.presetId === presetId,
    )
    return { ...preset, deckIds: decks.map((deck) => deck.id) }
  },
})
