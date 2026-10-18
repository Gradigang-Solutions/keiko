import { interfaceLanguages, type InterfaceLanguage } from '@keiko/core'
import type { CommandContext } from '../define.ts'

/** The interface languages by their English names, as the model is told them. */
const names: Record<InterfaceLanguage, string> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
  ja: 'Japanese',
  zh: 'Chinese',
  ko: 'Korean',
  ru: 'Russian',
  ar: 'Arabic',
}

const known = new Set<string>(interfaceLanguages)

/**
 * The language the user reads Keiko in, by its English name: the interface language set, or with
 * `system` the first of the device's preferred languages Keiko is translated into (as i18n
 * resolves it). Null when nothing says (a device that gives no preferred languages).
 */
export async function userLanguage(ctx: CommandContext): Promise<string | null> {
  const setting = await ctx.settings.get('general.language')
  const preferred = setting === 'system' ? (ctx.services.languages?.() ?? []) : [setting]
  for (const tag of preferred) {
    const primary = tag.toLowerCase().split('-')[0]!
    if (known.has(primary)) return names[primary as InterfaceLanguage]
  }
  return null
}
