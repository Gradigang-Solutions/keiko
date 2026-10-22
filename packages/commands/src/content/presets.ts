import {
  effectivePresetOf,
  effectivePresetSettings,
  presetSettingsPatch,
  schedulerDefaults,
  type PresetRow,
  type ReadTables,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import { settingsChanges, unsetStudySettings } from './decks.ts'
import { entityId, newId } from './lookup.ts'
import { markDeleted, namedId } from './writes.ts'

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

const presetCreate = defineCommand({
  id: 'preset.create',
  title: 'New preset',
  schema: presetSettingsPatch.extend({
    name: presetName,
    presetId: newId.optional(),
  }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'create', creates: 'presets' },
  async execute({ name, presetId: requested, ...settings }, ctx) {
    const existing = requested ? await ctx.store.get('presets', requested) : undefined
    if (existing && !existing.deleted) return { presetId: existing.id }
    // Same name and settings returns it; other settings are refused, never an edit, so a "new
    // preset" can't change what a shared one does.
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
    const presetId =
      requested ??
      (await namedId(ctx, 'presets', lower(name), (preset) => lower(preset.name) === lower(name)))
    const changes = settingsChanges(unsetStudySettings(), settings)
    await ctx.store.put('presets', {
      id: presetId,
      deleted: false,
      name,
      settings: { ...unsetStudySettings(), ...changes },
      createdAt: ctx.clock.now(),
    })
    return { presetId }
  },
})

const presetRename = defineCommand({
  id: 'preset.rename',
  title: 'Rename preset',
  schema: z.object({ presetId: entityId, name: presetName }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rename' },
  async execute({ presetId, name }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    if (preset.name === name) return
    const taken = (await livePresets(ctx)).some(
      (other) => other.id !== presetId && lower(other.name) === lower(name),
    )
    if (taken) throw new CommandError('failed', `A preset named "${name}" already exists`)
    await ctx.store.put('presets', { ...preset, name })
  },
})

const presetUpdate = defineCommand({
  id: 'preset.update',
  title: 'Edit preset',
  schema: presetSettingsPatch
    .extend({ presetId: entityId })
    .refine((p) => Object.keys(p).length > 1, 'Nothing to update'),
  writes: true,
  ai: 'propose',
  impact: { kind: 'setting' },
  async execute({ presetId, ...patch }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    const changes = settingsChanges(preset.settings, patch)
    if (changes) {
      await ctx.store.put('presets', { ...preset, settings: { ...preset.settings, ...changes } })
    }
  },
  async reschedules({ presetId, ...patch }, read) {
    const preset = await read.get('presets', presetId)
    if (!preset) return {}
    const changes = settingsChanges(preset.settings, patch)
    return { presets: [{ ...preset, settings: { ...preset.settings, ...changes } }] }
  },
})

const presetDelete = defineCommand({
  id: 'preset.delete',
  title: 'Delete preset',
  schema: z.object({ presetId: entityId }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ presetId }, ctx) {
    const preset = await ctx.store.get('presets', presetId)
    if (!preset) throw new CommandError('notFound', `No preset ${presetId}`)
    if (preset.deleted) return
    // Decks using it fall back as if they had none; undo gives it back to them.
    await markDeleted(ctx.store, 'presets', preset)
  },
  async reschedules({ presetId }, read) {
    const preset = await read.get('presets', presetId)
    return preset && !preset.deleted ? { presets: [{ ...preset, deleted: true }] } : {}
  },
})

async function decksByPreset(ctx: { store: ReadTables }) {
  const decks = (await ctx.store.all('decks')).filter((deck) => !deck.deleted)
  const byId = new Map(decks.map((deck) => [deck.id, deck]))
  const presets = new Map((await ctx.store.all('presets')).map((preset) => [preset.id, preset]))
  const using = new Map<string, string[]>()
  for (const deck of decks) {
    const preset = effectivePresetOf(byId, presets, deck.id)
    if (preset) using.set(preset.id, [...(using.get(preset.id) ?? []), deck.id])
  }
  return using
}

const presetList = defineQuery({
  id: 'preset.list',
  title: 'Presets',
  async run(_params, ctx) {
    const using = await decksByPreset(ctx)
    return (await livePresets(ctx)).map((preset) => ({
      id: preset.id,
      name: preset.name,
      decks: using.get(preset.id)?.length ?? 0,
    }))
  },
})

const presetGet = defineQuery({
  id: 'preset.get',
  title: 'Preset',
  schema: z.object({ presetId: entityId }),
  async run({ presetId }, ctx) {
    const preset = await requirePreset(ctx, presetId)
    // With the global values, so an editor can show an edit's effect before it's saved.
    const defaults = await schedulerDefaults(ctx.store)
    return {
      ...preset,
      deckIds: (await decksByPreset(ctx)).get(presetId) ?? [],
      effective: effectivePresetSettings(preset.settings, defaults),
      defaults,
    }
  },
})

export const commands = [presetCreate, presetRename, presetUpdate, presetDelete] as const

export const queries = [presetList, presetGet] as const
