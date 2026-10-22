import { decodeHTML } from 'entities'

const BLOCK_END =
  /<\/(p|div|li|h[1-6]|tr|td|th|details|summary|ul|ol|table|section|blockquote|pre)\s*>/gi

export function plainText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|head)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<rp\b[\s\S]*?<\/rp\s*>/gi, '')
    .replace(/<rt\b[^>]*>([\s\S]*?)<\/rt\s*>/gi, '($1)')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK_END, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<[^>]*>/g, '')
  return decodeHTML(text)
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

export const plainLine = (html: string): string => plainText(html).replaceAll('\n', ' ')
