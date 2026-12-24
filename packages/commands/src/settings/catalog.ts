import {
  interfaceLanguages,
  knownTimeZone,
  SCHEDULER_DEFAULTS,
  schedulerSettingSchemas,
} from '@keiko/core'
import { reasoningLevels } from '@keiko/ai'
import { darkThemeIds, lightThemeIds, themeIds } from '@keiko/tokens'
import { z } from 'zod'
import type { RunEffect } from '../define.ts'

export type SettingSection =
  'general' | 'review' | 'ai' | 'connectedApps' | 'appearance' | 'sync' | 'backup'

export const sectionTitles: Record<SettingSection, string> = {
  general: 'General',
  review: 'Review',
  ai: 'AI assistant',
  connectedApps: 'Connected apps',
  appearance: 'Appearance',
  sync: 'Sync & account',
  backup: 'Import & export',
}

export interface SettingSpec<S extends z.ZodType, I extends z.ZodType> {
  readonly title: string
  readonly section: SettingSection
  readonly scope: 'synced' | 'device'
  /** Never changed by AI/MCP: its own switch, how this device syncs, onboarding. */
  readonly hidden?: boolean
  readonly effects?: readonly RunEffect[]
  readonly unit?: 'percent'
  /** Bookkeeping no one sets by hand. */
  readonly palette?: false
  readonly schema: S
  readonly default: z.output<S>
  readonly input?: I
  /** For partial updates. */
  apply?(previous: z.output<S>, input: z.output<I>): z.output<S>
}

function setting<S extends z.ZodType, I extends z.ZodType = S>(
  spec: SettingSpec<S, I>,
): SettingSpec<S, I> {
  return spec
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a time as HH:MM')
const reminder = z.object({ enabled: z.boolean(), time })
const aiFeature = z.enum(['explain', 'chat', 'generation'])

export const settingSpecs = {
  'general.language': setting({
    title: 'Interface language',
    section: 'general',
    scope: 'device',
    // `system`: each device follows its own preferred languages.
    schema: z.enum(['system', ...interfaceLanguages]),
    default: 'system',
  }),
  'general.weekStart': setting({
    title: 'Week starts on',
    section: 'general',
    scope: 'synced',
    schema: z.enum(['monday', 'sunday', 'saturday']),
    default: 'monday',
  }),
  'general.dayStart': setting({
    title: 'Next day starts at',
    section: 'general',
    scope: 'synced',
    // Read on the quarter hour at or before it (core's schema): a time stored before day starts
    // were quarter hours (04:10) counts as 04:00, and stays as it was.
    schema: schedulerSettingSchemas['general.dayStart'],
    // A quarter hour: reviews are tallied in 15-minute buckets, which a study day never splits.
    input: z
      .string()
      .regex(/^([01]\d|2[0-3]):(00|15|30|45)$/, 'Expected a quarter hour as HH:MM (04:00, 04:15)'),
    default: SCHEDULER_DEFAULTS.dayStart,
  }),
  'general.startScreen': setting({
    title: 'Open on',
    section: 'general',
    scope: 'device',
    schema: z.enum(['home', 'decks', 'topics', 'lastScreen']),
    default: 'home',
  }),
  'general.resumeSession': setting({
    title: 'Resume unfinished session',
    section: 'general',
    scope: 'device',
    schema: z.boolean(),
    default: true,
  }),
  'general.onboarded': setting({
    palette: false,
    title: 'Setup done',
    section: 'general',
    scope: 'device',
    hidden: true,
    schema: z.boolean(),
    default: false,
  }),
  'general.dailyReminder': setting({
    title: 'Daily review reminder',
    section: 'general',
    scope: 'device',
    schema: reminder,
    default: { enabled: false, time: '09:00' },
  }),
  'general.streakReminder': setting({
    title: 'Streak reminder',
    section: 'general',
    scope: 'device',
    schema: reminder,
    default: { enabled: false, time: '20:00' },
  }),

  'review.scheduler': setting({
    title: 'Scheduler',
    section: 'review',
    scope: 'synced',
    schema: schedulerSettingSchemas['review.scheduler'],
    default: SCHEDULER_DEFAULTS.scheduler,
  }),
  'review.retention': setting({
    title: 'Desired retention',
    unit: 'percent',
    section: 'review',
    scope: 'synced',
    schema: schedulerSettingSchemas['review.retention'],
    default: SCHEDULER_DEFAULTS.desiredRetention,
  }),
  'review.learningSteps': setting({
    title: 'Learning steps',
    section: 'review',
    scope: 'synced',
    schema: schedulerSettingSchemas['review.learningSteps'],
    default: [...SCHEDULER_DEFAULTS.learningSteps],
  }),
  'review.maxInterval': setting({
    title: 'Maximum interval',
    section: 'review',
    scope: 'synced',
    schema: schedulerSettingSchemas['review.maxInterval'],
    default: SCHEDULER_DEFAULTS.maxInterval,
  }),
  'review.buryRelated': setting({
    title: 'Bury related cards',
    section: 'review',
    scope: 'synced',
    schema: z.boolean(),
    default: true,
  }),
  /** Minutes (Anki's default): a learning card this close comes early when nothing else is left. */
  'review.learnAhead': setting({
    title: 'Learn ahead limit',
    section: 'review',
    scope: 'synced',
    schema: z.number().int().min(0).max(120),
    default: 20,
  }),
  'review.showIntervals': setting({
    title: 'Show next interval',
    section: 'review',
    scope: 'synced',
    schema: z.boolean(),
    default: true,
  }),
  /** Per device: whether it plays sound is about where it is. */
  'review.autoplayAudio': setting({
    title: 'Play audio automatically',
    section: 'review',
    scope: 'device',
    schema: z.boolean(),
    default: true,
  }),
  'review.openMaterialOnAgain': setting({
    title: 'Open material after Again',
    section: 'review',
    scope: 'synced',
    schema: z.boolean(),
    default: false,
  }),

  'ai.enabled': setting({
    title: 'AI features',
    section: 'ai',
    scope: 'synced',
    hidden: true,
    schema: z.boolean(),
    default: false,
  }),
  'ai.model': setting({
    title: 'Model for a feature',
    section: 'ai',
    scope: 'device',
    // The AI doesn't choose its own model, nor its effort.
    hidden: true,
    schema: z.object({
      explain: z.string().nullable(),
      chat: z.string().nullable(),
      generation: z.string().nullable(),
    }),
    default: { explain: null, chat: null, generation: null },
    input: z.object({ feature: aiFeature, model: z.string().min(1) }),
    apply: (previous, { feature, model }) => ({ ...previous, [feature]: model }),
  }),
  'ai.effort': setting({
    title: 'Effort for a feature',
    section: 'ai',
    scope: 'device',
    hidden: true,
    schema: z.object({
      explain: z.enum(reasoningLevels),
      chat: z.enum(reasoningLevels),
      generation: z.enum(reasoningLevels),
    }),
    default: { explain: 'medium', chat: 'medium', generation: 'medium' },
    input: z.object({ feature: aiFeature, effort: z.enum(reasoningLevels) }),
    apply: (previous, { feature, effort }) => ({ ...previous, [feature]: effort }),
  }),
  'ai.stepLimit': setting({
    title: 'Steps before an answer pauses',
    section: 'ai',
    scope: 'synced',
    // The AI can't raise its own limit.
    hidden: true,
    schema: z.number().int().min(5).max(100),
    default: 25,
  }),

  /** Connected apps run on the server, which has no zone of its own; UTC while unset. */
  'connectedApps.timeZone': setting({
    title: 'Time zone for connected apps',
    section: 'connectedApps',
    scope: 'synced',
    schema: z
      .string()
      .refine(
        (zone) => knownTimeZone(zone) === zone,
        'Expected an IANA time zone, such as Europe/Paris',
      )
      .nullable(),
    default: null,
  }),

  'appearance.theme': setting({
    title: 'Theme',
    section: 'appearance',
    scope: 'device',
    schema: z.enum(['system', ...themeIds]),
    default: 'system',
  }),
  'appearance.lightTheme': setting({
    title: 'Light theme',
    section: 'appearance',
    scope: 'device',
    schema: z.enum(lightThemeIds),
    default: 'keikoLight',
  }),
  'appearance.darkTheme': setting({
    title: 'Dark theme',
    section: 'appearance',
    scope: 'device',
    schema: z.enum(darkThemeIds),
    default: 'keikoDark',
  }),
  'appearance.systemColors': setting({
    title: 'Use system colours',
    section: 'appearance',
    scope: 'device',
    schema: z.boolean(),
    default: false,
  }),
  'appearance.cardTextSize': setting({
    title: 'Card text size',
    section: 'appearance',
    scope: 'device',
    schema: z.number().int().min(-2).max(3),
    default: 0,
  }),
  'appearance.cardFont': setting({
    title: 'Card font',
    section: 'appearance',
    scope: 'device',
    schema: z.enum(['serif', 'sans']),
    default: 'serif',
  }),
  'appearance.density': setting({
    title: 'Density',
    section: 'appearance',
    scope: 'device',
    schema: z.enum(['comfortable', 'compact']),
    default: 'comfortable',
  }),
  'appearance.reduceMotion': setting({
    title: 'Reduce motion',
    section: 'appearance',
    scope: 'device',
    schema: z.boolean(),
    default: false,
  }),

  'sync.auto': setting({
    effects: ['liveSync'],
    title: 'Sync automatically',
    section: 'sync',
    scope: 'device',
    hidden: true,
    schema: z.boolean(),
    default: true,
  }),
  'sync.live': setting({
    effects: ['liveSync'],
    title: 'Live sync',
    section: 'sync',
    scope: 'device',
    hidden: true,
    schema: z.boolean(),
    default: false,
  }),
  'sync.media': setting({
    title: 'Sync media',
    section: 'sync',
    scope: 'device',
    hidden: true,
    schema: z.boolean(),
    default: true,
  }),
}

export const weekStartDay = { sunday: 0, monday: 1, saturday: 6 } as const

type Specs = typeof settingSpecs
export type SettingKey = keyof Specs
export type SettingValue<K extends SettingKey> = z.output<Specs[K]['schema']>
export type SettingInput<K extends SettingKey> = z.input<NonNullable<Specs[K]['input']>>

export const settingKeys = Object.keys(settingSpecs) as SettingKey[]

export function specOf(key: SettingKey): SettingSpec<z.ZodType, z.ZodType> {
  return settingSpecs[key] as unknown as SettingSpec<z.ZodType, z.ZodType>
}
