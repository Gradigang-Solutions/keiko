const SHOWN_IN_PAGE = new Set([
  'about:',
  'blob:',
  'content:',
  'data:',
  'file:',
  'filesystem:',
  'javascript:',
  'vbscript:',
  'view-source:',
])

export function leavesPage(url: string): boolean {
  try {
    return !SHOWN_IN_PAGE.has(new URL(url, 'https://keiko.invalid').protocol)
  } catch {
    return false
  }
}
