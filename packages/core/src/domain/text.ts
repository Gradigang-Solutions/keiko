/** Named entities a card's HTML commonly holds; numeric ones are read by their code. */
const entities: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  hellip: '…',
  mdash: '—',
  ndash: '–',
}

/** The blocks after which a line ends. */
const BLOCK_END =
  /<\/(p|div|li|h[1-6]|tr|td|th|details|summary|ul|ol|table|section|blockquote|pre)\s*>/gi

/**
 * HTML as the text a reader sees, the one reading of HTML as text (a face in a list, the AI's
 * views, search and sorting; a field's through `fieldText` in `packages/markdown`): scripts,
 * styles and comments gone, a ruby annotation as its base and reading (`用(よう)`), a line for
 * each block and list item, entities decoded, spaces collapsed and blank lines removed.
 */
export function plainText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|head)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<rp\b[\s\S]*?<\/rp\s*>/gi, '')
    .replace(/<rt\b[^>]*>([\s\S]*?)<\/rt\s*>/gi, '($1)')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK_END, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
      if (name[0] === '#') {
        const code =
          name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
        return Number.isFinite(code) ? String.fromCodePoint(code) : entity
      }
      return entities[name.toLowerCase()] ?? entity
    })
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/** HTML as one line of the text a reader sees: `plainText`, its lines joined by spaces. */
export const plainLine = (html: string): string => plainText(html).replaceAll('\n', ' ')
