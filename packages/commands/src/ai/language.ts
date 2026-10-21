import { interfaceLanguages, type InterfaceLanguage } from '@keiko/core'
import type { CommandContext } from '../define.ts'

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

/** `system`: the first preferred device language Keiko is translated into, if any. */
export async function userLanguage(ctx: CommandContext): Promise<string | null> {
  const setting = await ctx.settings.get('general.language')
  const preferred = setting === 'system' ? (ctx.services.languages?.() ?? []) : [setting]
  for (const tag of preferred) {
    const primary = tag.toLowerCase().split('-')[0]!
    if (known.has(primary)) return names[primary as InterfaceLanguage]
  }
  return null
}
