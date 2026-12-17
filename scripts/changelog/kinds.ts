export const APP = '@keiko/app'

export const KINDS = [
  { id: 'security', heading: '🔒 Security' },
  { id: 'feature', heading: '🚀 Features' },
  { id: 'enhancement', heading: '🌟 Enhancements' },
  { id: 'fix', heading: '🐛 Fixes' },
] as const

export type KindId = (typeof KINDS)[number]['id']

const pattern = new RegExp(`^(${KINDS.map((kind) => kind.id).join('|')}):\\s*`)

export function parseKind(note: string): { kind: KindId | undefined; text: string } {
  const match = pattern.exec(note)
  if (!match) return { kind: undefined, text: note }
  return { kind: match[1] as KindId, text: note.slice(match[0].length) }
}
