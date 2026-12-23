import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { readRelease } from '@keiko/data'
import { rewriteSection } from './changelog/section.ts'

const root = join(import.meta.dirname, '..')
const changesetDir = join(root, '.changeset')
const app = join(root, 'release')

const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim()

const git = (...args: string[]) => run('git', ...args)

const branch = process.env['GITHUB_REF_NAME'] || git('branch', '--show-current')

function changesetsIn(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .map((file) => join(dir, file))
}

function pendingChangesets(): string[] {
  const pre = join(changesetDir, 'pre.json')
  const exiting = existsSync(pre) && JSON.parse(readFileSync(pre, 'utf8')).mode === 'exit'
  return [
    ...changesetsIn(changesetDir),
    ...(exiting ? changesetsIn(join(changesetDir, 'pre')) : []),
  ].filter((file) => hasReleases(readFileSync(file, 'utf8')))
}

function hasReleases(changeset: string): boolean {
  const front = changeset.split(/^---\s*$/m)[1]?.trim() ?? ''
  return front !== '' && front !== '{}'
}

function versions(): Map<string, string> {
  const dirs = ['apps', 'packages'].flatMap((parent) =>
    readdirSync(join(root, parent)).map((name) => join(root, parent, name)),
  )
  const found = new Map<string, string>()
  for (const dir of [...dirs, app]) {
    const file = join(dir, 'package.json')
    if (!existsSync(file)) continue
    const { name, version } = JSON.parse(readFileSync(file, 'utf8'))
    found.set(name, version)
  }
  return found
}

const appVersion = () => versions().get('@keiko/app') ?? ''

function notes(version: string): string {
  const log = readFileSync(join(app, 'CHANGELOG.md'), 'utf8')
  const lines = log.split('\n')
  const start = lines.indexOf(`## ${version}`)
  if (start === -1) return ''
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '))
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .join('\n')
    .trim()
}

function groupAppChangelog() {
  const version = appVersion()
  const changelog = join(app, 'CHANGELOG.md')
  const highlights = join(app, 'HIGHLIGHTS.md')
  const config = JSON.parse(readFileSync(join(changesetDir, 'config.json'), 'utf8'))
  const text = existsSync(highlights) ? readFileSync(highlights, 'utf8') : undefined
  writeFileSync(
    changelog,
    rewriteSection(readFileSync(changelog, 'utf8'), version, text, config.changelog[1].repo),
  )
  if (!version.includes('-')) rmSync(highlights, { force: true })
}

function resolveNext() {
  const file = join(app, 'package.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const { compatibility } = readRelease(manifest)
  writeFileSync(file, `${JSON.stringify({ ...manifest, compatibility }, null, 2)}\n`)
}

function versionPackages() {
  run('pnpm', 'exec', 'changeset', 'version')
  groupAppChangelog()
  resolveNext()
  git('add', '-A')
  git('commit', '-m', branch === 'main' ? 'Version packages' : `Version packages (${branch})`)
  git('push', 'origin', `HEAD:${branch}`)
}

function releaseExists(tag: string): boolean {
  try {
    run('gh', 'release', 'view', tag, '--json', 'tagName')
    return true
  } catch {
    return false
  }
}

function tagRelease() {
  run('pnpm', 'exec', 'changeset', 'git-tag')
  const version = appVersion()
  const tag = `v${version}`
  if (!git('tag', '--list', tag)) git('tag', '-a', tag, '-m', tag)
  git('push', 'origin', '--tags')
  if (releaseExists(tag)) return
  const prerelease = version.includes('-') ? ['--prerelease'] : ['--latest']
  const body = notes(version) || 'No user-facing changes.'
  run(
    'gh',
    'release',
    'create',
    tag,
    '--verify-tag',
    '--title',
    tag,
    '--notes',
    body,
    ...prerelease,
  )
  console.log(`Released ${tag}`)
}

tagRelease()
if (pendingChangesets().length > 0) {
  versionPackages()
  tagRelease()
}

const output = process.env['GITHUB_OUTPUT']
if (output) appendFileSync(output, `version=${appVersion()}\n`)
