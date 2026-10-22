import type { CnFunction } from 'cn'
import { createCn } from 'cn/config'

// Merges class lists knowing Keiko's token names: unconfigured, `text-ui` reads as a colour and is
// dropped beside `text-ink-3`.
export const cn: CnFunction = createCn({
  // Tailwind 4 keeps an explicit `leading-*` over a text size's own line height, so a size
  // doesn't drop it.
  override: { conflictingClassGroups: { 'font-size': [] } },
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'micro',
            'caption',
            'meta',
            'ui',
            'body',
            'lead',
            'reading',
            'title',
            'figure',
            'page-title',
            'display',
            'jumbo',
          ],
        },
      ],
      shadow: [{ shadow: ['raised', 'selected', 'overlay', 'float', 'review-card'] }],
      tracking: [{ tracking: ['caps', 'column', 'heading', 'display'] }],
      leading: [{ leading: ['reading'] }],
      rounded: [{ rounded: ['swatch'] }],
      'max-w': [{ 'max-w': ['reading', 'review', 'prompt', 'dialog', 'form', 'editor'] }],
      w: [{ w: ['overlay'] }],
      size: [{ size: ['mark'] }],
    },
  },
})
