import { expect, test } from 'vitest'
import { renderHtml } from '../src/index.ts'

test('an Anki style in hsl() or a named colour takes the theme like a hex one', () => {
  const html = renderHtml(
    '<span style="color: hsl(0, 0%, 5%)">ink</span>' +
      '<div style="background-color: ivory">paper</div>' +
      '<span style="color: crimson">red</span>',
  )
  expect(html).not.toContain('hsl(0, 0%, 5%)')
  expect(html).not.toContain('ivory')
  expect(html).toContain('oklch(from crimson')
})
