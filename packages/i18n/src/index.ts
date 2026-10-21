import { createIntl, createIntlCache, type IntlShape } from '@formatjs/intl'
import { interfaceLanguages, rightToLeft, type InterfaceLanguage } from '@keiko/core'
import { ar } from './messages/ar.ts'
import { de } from './messages/de.ts'
import { en } from './messages/en.ts'
import { es } from './messages/es.ts'
import { fr } from './messages/fr.ts'
import { it } from './messages/it.ts'
import { ja } from './messages/ja.ts'
import { ko } from './messages/ko.ts'
import { ru } from './messages/ru.ts'
import { zh } from './messages/zh.ts'

export { en }
export type MessageKey = keyof typeof en
export type Catalog = Partial<Record<MessageKey, string>>

const catalogs: Record<InterfaceLanguage, Catalog> = { en, fr, es, de, it, ja, zh, ko, ru, ar }

export type LanguageSetting = 'system' | InterfaceLanguage

const known = new Set<string>(interfaceLanguages)

// Matched by primary subtag (`pt-BR` → `pt`); English when none matches.
export function resolveLanguage(
  setting: LanguageSetting,
  preferred: readonly string[],
): InterfaceLanguage {
  if (setting !== 'system') return setting
  for (const tag of preferred) {
    const primary = tag.toLowerCase().split('-')[0]!
    if (known.has(primary)) return primary as InterfaceLanguage
  }
  return 'en'
}

export const directionOf = (language: InterfaceLanguage): 'ltr' | 'rtl' =>
  rightToLeft.has(language) ? 'rtl' : 'ltr'

export function messagesOf(language: InterfaceLanguage): Record<MessageKey, string> {
  return { ...en, ...catalogs[language] }
}

const cache = createIntlCache()

export function createTranslator(language: InterfaceLanguage): {
  intl: IntlShape<string>
  t(key: MessageKey, values?: Record<string, string | number>): string
} {
  const intl = createIntl(
    { locale: language, defaultLocale: 'en', messages: messagesOf(language) },
    cache,
  )
  return { intl, t: (key, values) => intl.formatMessage({ id: key }, values) }
}
