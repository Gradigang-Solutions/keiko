/**
 * The languages Keiko's interface is translated into (docs/architecture/i18n.md), as BCP 47
 * codes. `zh` is Simplified Chinese.
 */
export const interfaceLanguages = [
  'en',
  'fr',
  'es',
  'de',
  'it',
  'ja',
  'zh',
  'ko',
  'ru',
  'ar',
] as const
export type InterfaceLanguage = (typeof interfaceLanguages)[number]

/** Languages written right to left. */
export const rightToLeft: ReadonlySet<InterfaceLanguage> = new Set(['ar'])
