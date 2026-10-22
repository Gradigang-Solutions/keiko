// Fails on Tailwind classes tied to left or right, on text sizes written in px instead of a type
// role (`text-meta`, `text-ui`…), on a relative import that leaves its feature, its page folder or
// the worker (another feature is reached through its index.ts, another page never), and on a file
// over 200 lines or a page file over 80. A class that must stay is allowed with
// `direction-ok: <reason>` or `type-ok: <reason>` on its line or the line above; a long file with
// `size-ok: <reason>` on its first line.
import { readdirSync, readFileSync, statSync } from 'node:fs'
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
for (const file of [...dirs].flatMap((dir) => [...files(dir)])) {
  const source = readFileSync(file, 'utf8')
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
