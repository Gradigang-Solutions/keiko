import { strFromU8 } from 'fflate'

/** NUL or a surrogate: the only code units that may need cleaning. */
const suspect = /[\0\ud800-\udfff]/

/**
 * Text as Keiko can keep it: events refuse NUL and unpaired surrogates (core's event catalog),
 * which old collections may hold. NULs are dropped; unpaired surrogates become U+FFFD.
 */
export function cleanText(value: string): string {
  if (!suspect.test(value)) return value
  let text = ''
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    const next = value.charCodeAt(i + 1)
    if (unit >= 0xd800 && unit <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      text += value[i]! + value[++i]!
    } else if (unit >= 0xd800 && unit <= 0xdfff) text += '\ufffd'
    else if (unit !== 0) text += value[i]!
  }
  return text
}

/** UTF-8 bytes as clean text. */
export const textOf = (bytes: Uint8Array) => cleanText(strFromU8(bytes))

/** JSON whose strings are clean text (escapes such as `\u0000` are decoded by the parse). */
export const parseJson = (text: string): unknown =>
  JSON.parse(text, (_key, value: unknown) => (typeof value === 'string' ? cleanText(value) : value))
