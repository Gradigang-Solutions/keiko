import type { NoteTypeSnapshot } from './notes.ts'

/**
 * Where content names a media file, whatever wrote it: Anki's sounds (`[sound:a.mp3]`), HTML
 * attributes (`src`, `href`, `data`, `poster`, quoted or not), Markdown images and links
 * (`![](a.png)`, `[a](<my file.pdf>)`) and CSS (`url('_font.ttf')`). One group per form holds
 * the name as written.
 */
const REFERENCE =
  /\[sound:(?<sound>[^\]]+)\]|\b(?:src|href|data|poster)\s*=\s*(?:"(?<dq>[^"]*)"|'(?<sq>[^']*)'|(?<bare>[^\s"'>]+))|\]\(\s*(?:<(?<angle>[^>]*)>|(?<md>[^\s)]+))|url\(\s*(?:"(?<cssDq>[^"]*)"|'(?<cssSq>[^']*)'|(?<css>[^\s"')]+))\s*\)/dgi

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/**
 * The file a reference names: its HTML entities read, then URL-decoded (`my%20cell.png`), or as
 * written when it doesn't decode (`50%_off.png`, a name Anki keeps as it is). Null for what isn't
 * a file of the library: a web address (`https:`, `//`, `data:`), an anchor, nothing.
 */
function fileOf(written: string): string | null {
  const value = written
    .trim()
    .replace(/&(amp|lt|gt|quot|apos);/gi, (_, name: string) => ENTITIES[name.toLowerCase()]!)
  if (!value || value.startsWith('#') || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(value)) return null
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Each reference in `text`: the name as written, where it is, and the file it names. */
function* referencesIn(text: string) {
  for (const match of text.matchAll(REFERENCE)) {
    const form = Object.keys(match.groups!).find((key) => match.groups![key] !== undefined)
    if (form === undefined) continue
    const written = match.groups![form]!
    const name = fileOf(written)
    if (name === null) continue
    yield { name, written, at: match.indices!.groups![form]![0] }
  }
}

/** The media files `text` names (HTML, Markdown, CSS or a template), each once. */
export function mediaNamesIn(text: string): Set<string> {
  return new Set([...referencesIn(text)].map((reference) => reference.name))
}

/**
 * `text` with the files it names renamed: `rename` gives a file's new name, or undefined to keep
 * it. A name written URL-encoded is written encoded again.
 */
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

/**
 * The media files a note type and a note's fields name: the fields' values, the templates and the
 * styling (a font in `@font-face`, a script a template loads). The one reading of media
 * references: purge keeps what it finds, export packs it, import renames it.
 */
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
