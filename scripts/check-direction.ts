// Fails on Tailwind classes tied to left or right; a class that must stay physical is allowed
// with `direction-ok: <reason>` on its line or the line above.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = join(import.meta.dirname, '..')
const dirs = ['apps/web/src', 'packages/ui-web/src'].map((dir) => join(root, dir))

const physical =
  /^-?(m[lr]|p[lr]|left|right|border-[lr]|rounded-[lr]|rounded-[tb][lr]|scroll-m[lr]|scroll-p[lr])(-|$)|^(text|float|clear)-(left|right)$/

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(tsx?|css)$/.test(name)) yield path
  }
}

const problems: string[] = []
for (const file of [...dirs].flatMap((dir) => [...files(dir)])) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, i) => {
    if (line.includes('direction-ok:') || lines[i - 1]?.includes('direction-ok:')) return
    if (/^\s*(\/\/|\/?\*)/.test(line)) return
    for (const [, text] of line.matchAll(/["'`]([^"'`]*)["'`]/g)) {
      for (const token of text!.split(/\s+/)) {
        const utility = token.slice(token.lastIndexOf(':') + 1)
        if (physical.test(utility)) {
          problems.push(`${relative(root, file)}:${i + 1}: ${token}`)
        }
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
