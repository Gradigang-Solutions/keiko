import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { writeIcons } from './icons.ts'
import { writeSplashThemes } from './themes.ts'
import { versionCode } from './versionCode.ts'

const here = import.meta.dirname
const project = join(here, 'android')

const { values: options } = parseArgs({
  options: { debug: { type: 'boolean', default: false }, flavor: { type: 'string' } },
})

const { version } = JSON.parse(readFileSync(join(here, '../../release/package.json'), 'utf8')) as {
  version: string
}
const flavor = options.flavor ?? (version.includes('-') ? 'rc' : 'keiko')
if (flavor !== 'rc' && flavor !== 'keiko') throw new Error(`No flavor named ${flavor}`)
const type = options.debug ? 'debug' : 'release'

const capitalized = (word: string) => word[0]!.toUpperCase() + word.slice(1)
const run = (command: string, args: string[], cwd = here, env = {}) =>
  execFileSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })

writeSplashThemes(join(project, 'app/src/main/res'))
writeIcons(join(project, 'app/src'))
run(
  'pnpm',
  [
    '--filter',
    '@keiko/web',
    'exec',
    'vite',
    'build',
    '--outDir',
    join(here, 'www'),
    '--emptyOutDir',
  ],
  here,
  { KEIKO_NATIVE: '1', KEIKO_BUILD: options.debug ? 'dev' : flavor },
)
run('pnpm', ['exec', 'cap', 'sync', 'android'])
run(
  './gradlew',
  [
    `assemble${capitalized(flavor)}${capitalized(type)}`,
    `-PkeikoVersion=${version}`,
    `-PkeikoVersionCode=${versionCode(version)}`,
  ],
  project,
)
console.log(join(project, 'app/build/outputs/apk', flavor, type))
