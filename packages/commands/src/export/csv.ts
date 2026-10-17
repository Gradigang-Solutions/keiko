/**
 * A CSV file's text, marked as UTF-8 by a byte order mark first: Excel (and Numbers) read a CSV
 * without one in the system's older encoding (Mac Roman, Windows-1252), which garbles everything
 * past ASCII (kana, kanji, accents). Readers that don't need it skip it.
 */
export const csvText = (content: string) => `\uFEFF${content}`
