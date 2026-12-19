import { KINDS, parseKind, type KindId } from './kinds.ts'

function items(body: string[]): string[][] {
  const found: string[][] = []
  for (const line of body) {
    if (line.startsWith('- ')) found.push([line.slice(2)])
    else if (line.startsWith('#')) continue
    else found.at(-1)?.push(line)
  }
  return found.map((item) => {
    while (item.length > 1 && item.at(-1)?.trim() === '') item.pop()
    return item
  })
}

function demoteHeadings(markdown: string): string {
  let fenced = false
  return markdown
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
      if (fenced) return line
      return line.replace(
        /^(#{1,6}) /,
        (_, hashes: string) => `${'#'.repeat(Math.min(6, hashes.length + 3))} `,
      )
    })
    .join('\n')
}

function list(heading: string, entries: string[][]): string {
  const lines = entries.map(([first, ...rest]) => [`- ${first}`, ...rest].join('\n'))
  return `### ${heading}\n\n${lines.join('\n')}`
}

function grouped(body: string[]): string[] {
  const byKind = new Map<KindId | undefined, string[][]>()
  for (const [first = '', ...rest] of items(body)) {
    const { kind, text } = parseKind(first)
    byKind.set(kind, [...(byKind.get(kind) ?? []), [text, ...rest]])
  }
  const sections = KINDS.filter((kind) => byKind.has(kind.id)).map((kind) =>
    list(kind.heading, byKind.get(kind.id) ?? []),
  )
  const other = byKind.get(undefined)
  return other ? [...sections, list('Other changes', other)] : sections
}

export function rewriteSection(
  changelog: string,
  version: string,
  highlights: string | undefined,
  repo: string,
): string {
  const lines = changelog.split('\n')
  const start = lines.indexOf(`## ${version}`)
  if (start === -1) return changelog
  const next = lines.findIndex((line, i) => i > start && line.startsWith('## '))
  const end = next === -1 ? lines.length : next
  const changes = grouped(lines.slice(start + 1, end))
  const intro = highlights?.trim() ? [`### Highlights\n\n${demoteHeadings(highlights.trim())}`] : []
  const final = !version.includes('-')
  const previous = lines
    .slice(end)
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).trim())
    .find((earlier) => !final || !earlier.includes('-'))
  const compare = previous
    ? [`**Full Changelog**: https://github.com/${repo}/compare/v${previous}...v${version}`]
    : []
  const parts = changes.length > 0 || intro.length > 0 ? [...intro, ...changes, ...compare] : []
  const section = parts.length > 0 ? ['', parts.join('\n\n'), ''] : ['']
  return [...lines.slice(0, start + 1), ...section, ...lines.slice(end)].join('\n')
}
