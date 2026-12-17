import { getCommitInfo } from '@changesets/get-github-info'
import { APP, parseKind } from './kinds.ts'

interface Changeset {
  summary: string
  releases: { name: string }[]
  commit?: string
}

interface Options {
  repo: string
}

async function attribution(commit: string | undefined, repo: string): Promise<string> {
  if (!commit) return ''
  const info = await getCommitInfo({ commit, repo })
  if (!info) return ''
  const by = info.author ? ` by @${info.author.login}` : ''
  const where = info.pull ? `#${info.pull.number}` : info.commit.markdownLink
  return `${by} in ${where}`
}

async function getReleaseLine(changeset: Changeset, _type: string, options: Options | null) {
  const [first = '', ...rest] = changeset.summary.trim().split('\n')
  const { kind, text } = parseKind(first)
  const continuation = rest.map((line) => (line ? `\n  ${line}` : '\n')).join('')
  if (!changeset.releases.some((release) => release.name === APP)) return `- ${text}${continuation}`
  if (!options?.repo) throw new Error('The changelog generator needs { "repo": "<owner>/<name>" }')
  const prefix = kind ? `${kind}: ` : ''
  const by = await attribution(changeset.commit, options.repo)
  const note = by ? text.replace(/\.$/, '') : text
  return `- ${prefix}${note}${by}${continuation}`
}

export default {
  getReleaseLine,
  getDependencyReleaseLine: () => '',
}
