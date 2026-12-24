import { expect, test } from 'vitest'
import { fieldToHtml } from '../src/index.ts'

test('a Markdown field of one paragraph sits in the line its template puts it in', () => {
  const html = (source: string) => fieldToHtml(source, 'markdown').trim()
  expect(html('**Bavaria** in $x$')).toMatch(/^<strong>Bavaria<\/strong> in <code/)
  expect(html('One\n\nTwo')).toMatch(/^<p>One<\/p>\s*<p>Two<\/p>$/)
  expect(html('- One')).toContain('<ul>')
  expect(html('<p class="big">One</p>')).toBe('<p class="big">One</p>')
})
