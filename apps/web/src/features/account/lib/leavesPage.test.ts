import { expect, test } from 'vitest'
import { leavesPage } from './leavesPage.ts'

test('a connected app’s address is followed unless it would run or show in the page', () => {
  const followed = [
    'cursor://anysphere.cursor-mcp/oauth/callback?code=1',
    'vscode://vscode.github-authentication/did-authenticate?code=1',
    'http://localhost:6274/callback?code=1',
    'https://claude.ai/api/mcp/auth_callback?code=1',
  ]
  const refused = [
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'blob:https://keiko.test/1',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
  ]
  expect(followed.filter((url) => !leavesPage(url))).toEqual([])
  expect(refused.filter(leavesPage)).toEqual([])
})
