import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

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

async function releaseVersionPr() {
  const head = `changeset-release/${branch}`
  const title = branch === 'main' ? 'Version packages' : `Version packages (${branch})`
  const before = versions()
  git('switch', '-C', head)
  run('pnpm', 'exec', 'changeset', 'version')
  git('add', '-A')
  git('commit', '-m', title)
  git('push', '--force', 'origin', head)
  const commit = git('rev-parse', 'HEAD')
  const bumped = [...versions()]
    .filter(([name, version]) => before.get(name) !== version)
    .map(([name, version]) => `- \`${name}\` ${before.get(name)} → ${version}`)
  const body = [
    `Merging this releases \`v${appVersion()}\`.`,
    '',
    notes(appVersion()) || 'No user-facing changes.',
    '',
    '### Packages',
    '',
    ...bumped,
  ].join('\n')
  const open = run('gh', 'pr', 'list', '--head', head, '--base', branch, '--state', 'open')
  const number = open.split('\t')[0]
  if (number) run('gh', 'pr', 'edit', number, '--title', title, '--body', body)
  else run('gh', 'pr', 'create', '--head', head, '--base', branch, '--title', title, '--body', body)
  await checksPass(head, commit)
  run('gh', 'pr', 'merge', head, '--squash', '--match-head-commit', commit)
  git('fetch', 'origin', branch)
  git('switch', '--detach', 'FETCH_HEAD')
  tagRelease()
}

async function checksPass(head: string, commit: string) {
  for (let waited = 0; waited < 20 * 60; waited += 15) {
    const pr = JSON.parse(run('gh', 'pr', 'view', head, '--json', 'headRefOid,statusCheckRollup'))
    const checks = pr.statusCheckRollup as { name: string; status: string; conclusion: string }[]
    const current = pr.headRefOid === commit
    if (current && checks.length > 0 && checks.every((check) => check.status === 'COMPLETED')) {
      const failed = checks.filter((check) => !['SUCCESS', 'SKIPPED'].includes(check.conclusion))
      if (failed.length === 0) return
      throw new Error(`CI failed on ${head}: ${failed.map((check) => check.name).join(', ')}`)
    }
    await sleep(15_000)
  }
  throw new Error(`CI didn't finish on ${head} within 20 minutes`)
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
if (pendingChangesets().length > 0) await releaseVersionPr()
