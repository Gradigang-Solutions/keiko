import type { NoteTypeSnapshot } from './notes.ts'

// Anki sounds, HTML attributes, Markdown images and links, CSS `url()`: one group per form.
const REFERENCE =
  /\[sound:(?<sound>[^\]]+)\]|\b(?:src|href|data|poster)\s*=\s*(?:"(?<dq>[^"]*)"|'(?<sq>[^']*)'|(?<bare>[^\s"'>]+))|\]\(\s*(?:<(?<angle>[^>]*)>|(?<md>[^\s)]+))|url\(\s*(?:"(?<cssDq>[^"]*)"|'(?<cssSq>[^']*)'|(?<css>[^\s"')]+))\s*\)/dgi

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const characterOf = (_: string, name?: string, hex?: string, decimal?: string) =>
  name
    ? ENTITIES[name.toLowerCase()]!
    : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))

// Kept as written when it doesn't URL-decode (`50%_off.png`), as Anki does.
export function mediaNameIn(written: string): string | null {
  const value = written
    .trim()
    .replace(/&(?:(amp|lt|gt|quot|apos)|#x([0-9a-f]{1,5})|#(\d{1,6}));/gi, characterOf)
  if (!value || value.startsWith('#') || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(value)) return null
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function* referencesIn(text: string) {
  for (const match of text.matchAll(REFERENCE)) {
    const form = Object.keys(match.groups!).find((key) => match.groups![key] !== undefined)
    if (form === undefined) continue
    const written = match.groups![form]!
    const name = mediaNameIn(written)
    if (name === null) continue
    yield { name, written, at: match.indices!.groups![form]![0] }
  }
}

export function mediaNamesIn(text: string): Set<string> {
  return new Set([...referencesIn(text)].map((reference) => reference.name))
}

export function renameMedia(text: string, rename: (name: string) => string | undefined): string {
  let out = ''
  let last = 0
  for (const { name, written, at } of referencesIn(text)) {
    const to = rename(name)
    if (to === undefined || to === name) continue
    out += text.slice(last, at) + (written.trim() === name ? to : encodeURI(to))
    last = at + written.length
  }
  return out + text.slice(last)
}

/** Anki keeps names with a leading `_` for templates and styling to use however they like. */
export const mediaInUse = (name: string, named: ReadonlySet<string>) =>
  name.startsWith('_') || named.has(name)

export function mediaReferences(
  noteType: Pick<NoteTypeSnapshot, 'templates' | 'css'> | null,
  values: Readonly<Record<string, string>>,
): Set<string> {
  const texts = [
    ...Object.values(values),
    ...(noteType
      ? [noteType.css, ...noteType.templates.flatMap((template) => [template.front, template.back])]
      : []),
  ]
  const names = new Set<string>()
  for (const text of texts) for (const name of mediaNamesIn(text)) names.add(name)
  return names
}
