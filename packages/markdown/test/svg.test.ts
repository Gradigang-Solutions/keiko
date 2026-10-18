import { describe, expect, test } from 'vitest'
import { renderHtml } from '../src/index.ts'

// A pitch accent graph as Japanese decks draw it (まいつき, heiban): lines and dots, black on white.
const pitch =
  'まいつき<br><svg class="pitch" height="75px" viewbox="0 0 172 75" width="172px">' +
  '<text style="font-size:20px;font-family:sans-serif;fill:#000;" x="5" y="67.5">ま</text>' +
  '<path d="m 16,30 35,-25" style="fill:none;stroke:#000;stroke-width:1.5;"></path>' +
  '<circle cx="16" cy="30" r="5" style="opacity:1;fill:#000;"></circle>' +
  '<circle cx="156" cy="5" r="3.25" style="opacity:1;fill:#fff;"></circle></svg>'

describe('drawings in card HTML', () => {
  test('an SVG drawing keeps its shapes, its black and white following the theme', () => {
    const html = renderHtml(pitch)
    expect(html).toContain('viewBox="0 0 172 75"')
    expect(html).toContain('<path d="m 16,30 35,-25"')
    expect(html).toContain('<circle cx="16" cy="30" r="5"')
    expect(html).toContain('stroke: currentColor')
    expect(html).toContain('fill: var(--card-paper, #fff)')
    // Its text is drawn once, in the drawing, not loose beside it.
    expect(html.match(/ま/g)).toHaveLength(2)
  })

  test('nothing in a drawing runs or loads', () => {
    const html = renderHtml(
      '<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><circle r="5"/></a>' +
        '<foreignObject><iframe src="https://example.com"></iframe></foreignObject>' +
        '<image href="https://example.com/x.png"/><use href="#x"/><animate attributeName="r"/></svg>',
    )
    expect(html).not.toMatch(/onload|script|javascript|foreignObject|iframe|<image|<use|animate/i)
    expect(html).toContain('<circle r="5"')
  })
})
