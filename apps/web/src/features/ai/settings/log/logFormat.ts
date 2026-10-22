import { modelOf, type LoggedRequest } from '@keiko/ai'
import type { QueryMap } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import type { useFormat } from '@/lib/i18n/useFormat'
import type { useT } from '@/lib/i18n/useT'

export type LogGroup = QueryMap['ai.request.group.list']['result']['groups'][number]
export type LogRequest = LogGroup['requests'][number]

export const ranges = [
  { days: 7, label: 'settings.logRange.week' },
  { days: 30, label: 'settings.logRange.month' },
  { days: 90, label: 'settings.logRange.quarter' },
  { days: null, label: 'settings.logRange.all' },
] as const

export const featureLabels: Record<LoggedRequest['feature'], MessageKey> = {
  explain: 'settings.feature.explain',
  chat: 'settings.feature.chat',
  generation: 'settings.feature.generation',
  test: 'settings.feature.test',
}

export const modelName = (id: string) => modelOf(id)?.short ?? modelOf(id)?.name ?? id

/** The share of input read from the cache; output is never cached. */
export const cacheHit = (
  format: ReturnType<typeof useFormat>,
  { input, cached }: { input: number; cached: number },
) => (input > 0 ? format.percent(cached / input) : '-')

/** Why a request missed the cache: the first part that changed, or the cache expired. */
export function cacheNoteOf(
  t: ReturnType<typeof useT>,
  note: NonNullable<LogRequest['cacheNote']>,
): string {
  switch (note.part) {
    case 'tools':
      return t('settings.logCacheTools')
    case 'instructions':
      return t('settings.logCacheInstructions')
    case 'settings':
      return t('settings.logCacheSettings')
    case 'message':
      return t('settings.logCacheMessage', { n: note.index + 1 })
    case 'expired':
      return t('settings.logCacheExpired', { minutes: note.minutes })
  }
}
