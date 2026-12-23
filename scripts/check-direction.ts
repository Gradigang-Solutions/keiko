// Fails on Tailwind classes tied to left or right, on text sizes written in px instead of a type
// role (`text-meta`, `text-ui`…), on a relative import that leaves its feature, its page folder or
// the worker (another feature is reached through its index.ts, another page never), and on a file
// over 200 lines or a page file over 80, and on a file in shared/ that fewer than two areas use (a
// feature, a page folder, app/, theme/ or the worker, counted through other shared/ files). A class
// that must stay is allowed with `direction-ok: <reason>` or `type-ok: <reason>` on its line or the
// line above; a long file with `size-ok: <reason>` on its first line.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const root = join(import.meta.dirname, '..')
const dirs = ['apps/web/src', 'packages/ui-web/src'].map((dir) => join(root, dir))

const pxText = /^text-\[\d+(\.\d+)?px\]$/

const physical =
  /^-?(m[lr]|p[lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|scroll-m[lr]|scroll-p[lr])(-|$)|^(text|float|clear)-(left|right)$/

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(tsx?|css)$/.test(name)) yield path
  }
}

const src = join(root, 'apps/web/src')
const shared = join(src, 'shared')
const features = join(root, 'apps/web/src/features')
const pages = join(root, 'apps/web/src/pages')
const worker = join(root, 'apps/web/src/worker')
const sized = ['shared', 'features', 'pages', 'app', 'worker'].map((dir) =>
  join(root, 'apps/web/src', dir),
)
const problems: string[] = []
const long: string[] = []
const sizes: string[] = []
const leaving: string[] = []
const importers = new Map<string, Set<string>>()
const target = (from: string, path: string) => {
  const base = path.startsWith('@/') ? join(src, path.slice(2)) : resolve(dirname(from), path)
  return ['.ts', '.tsx', '/index.ts', ''].map((ext) => base + ext).find((p) => existsSync(p))
}
for (const file of [...dirs].flatMap((dir) => [...files(dir)])) {
  const source = readFileSync(file, 'utf8')
  if (file.startsWith(src + sep)) {
    for (const [, path] of source.matchAll(/(?:from|import)\s+'((?:@\/|\.)[^']*)'/g)) {
      const imported = target(file, path!)
      if (imported) importers.set(imported, (importers.get(imported) ?? new Set()).add(file))
    }
  }
  const folder = [features, pages].find((dir) => file.startsWith(dir + sep))
  const own = folder
    ? join(folder, relative(folder, file).split(sep)[0]!)
    : file.startsWith(worker + sep)
      ? worker
      : null
  if (own) {
    for (const [, path] of source.matchAll(/from\s+'(\.{1,2}\/[^']*)'/g)) {
      if (!resolve(dirname(file), path!).startsWith(own + sep)) {
        leaving.push(`${relative(root, file)}: ${path}`)
      }
    }
  }
  const lines = source.split('\n')
  const limit =
    dirname(dirname(file)) === pages && file.endsWith('Page.tsx')
      ? 80
      : sized.some((dir) => file.startsWith(dir + sep))
        ? 200
        : null
  const length = source.endsWith('\n') ? lines.length - 1 : lines.length
  if (limit !== null && length > limit && !lines[0]!.includes('size-ok:')) {
    long.push(`${relative(root, file)}: ${length} lines (at most ${limit})`)
  }
  lines.forEach((line, i) => {
    const allowed = (mark: string) => line.includes(mark) || lines[i - 1]?.includes(mark)
    if (/^\s*(\/\/|\/?\*)/.test(line)) return
    for (const [, text] of line.matchAll(/["'`]([^"'`]*)["'`]/g)) {
      for (const token of text!.split(/\s+/)) {
        const utility = token.slice(token.lastIndexOf(':') + 1)
        const where = `${relative(root, file)}:${i + 1}: ${token}`
        if (physical.test(utility) && !allowed('direction-ok:')) problems.push(where)
        if (pxText.test(utility) && !allowed('type-ok:')) sizes.push(where)
      }
    }
  })
}

const areaOf = (file: string) => {
  const [top, name] = relative(src, file).split(sep)
  return top === 'features' || top === 'pages' ? `${top}/${name}` : top!
}
function areasUsing(file: string, seen: Set<string>): Set<string> {
  const areas = new Set<string>()
  for (const user of importers.get(file) ?? []) {
    if (seen.has(user)) continue
    seen.add(user)
    if (user.startsWith(shared + sep)) for (const area of areasUsing(user, seen)) areas.add(area)
    else areas.add(areaOf(user))
  }
  return areas
}
const lonely = [...files(shared)]
  .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts'))
  .flatMap((file) => {
    const areas = [...areasUsing(file, new Set())]
    return areas.length < 2 ? [`${relative(root, file)}: ${areas.join(', ') || 'unused'}`] : []
  })

if (problems.length > 0) {
  console.error(
    `Classes tied to left or right (use start/end: ms-, pe-, start-, text-start…):\n${problems
      .map((problem) => `  ${problem}`)
      .join('\n')}`,
  )
  process.exit(1)
}
if (sizes.length > 0) {
  console.error(
    `Text sizes in px (use a type role: text-meta, text-ui, text-body…):\n${sizes
      .map((size) => `  ${size}`)
      .join('\n')}`,
  )
  process.exit(1)
}
if (leaving.length > 0) {
  console.error(
    `Relative imports that leave their feature, page or the worker (import @/features/<name>):\n${leaving
      .map((line) => `  ${line}`)
      .join('\n')}`,
  )
  process.exit(1)
}
if (long.length > 0) {
  console.error(
    `Files too long (split them, or say why on the first line with size-ok: <reason>):\n${long
      .map((line) => `  ${line}`)
      .join('\n')}`,
  )
  process.exit(1)
}
if (lonely.length > 0) {
  console.error(
    `Files in shared/ that fewer than two areas use (move each to the one that does):\n${lonely
      .map((line) => `  ${line}`)
      .join('\n')}`,
  )
  process.exit(1)
}
