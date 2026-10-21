// `zh` is Simplified Chinese.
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

export const rightToLeft: ReadonlySet<InterfaceLanguage> = new Set(['ar'])
