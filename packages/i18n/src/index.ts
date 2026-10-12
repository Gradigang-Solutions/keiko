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
/** A translation: any of the English keys; the rest fall back to English. */
export type Catalog = Partial<Record<MessageKey, string>>

const catalogs: Record<InterfaceLanguage, Catalog> = { en, fr, es, de, it, ja, zh, ko, ru, ar }

/** The `general.language` setting's values. */
export type LanguageSetting = 'system' | InterfaceLanguage

const known = new Set<string>(interfaceLanguages)

/**
 * The interface language: the setting's, or with `system` the first of the device's preferred
 * languages (`navigator.languages`) Keiko is translated into, by its primary subtag (`pt-BR` →
 * `pt`, `zh-TW` → `zh`); English when none is.
 */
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

/** Every message in `language`, English where it has no translation yet. */
export function messagesOf(language: InterfaceLanguage): Record<MessageKey, string> {
  return { ...en, ...catalogs[language] }
}

const cache = createIntlCache()

/** Messages, dates, numbers and plurals in `language`, for code outside React. */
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
