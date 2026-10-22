import type { CnFunction } from 'cn'
import { createCn } from 'cn/config'

// Merges class lists knowing Keiko's token names: unconfigured, `text-ui` reads as a colour and is
// dropped beside `text-ink-3`.
export const cn: CnFunction = createCn({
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
      leading: [{ leading: ['reading', 'prose'] }],
      rounded: [{ rounded: ['swatch'] }],
      'max-w': [{ 'max-w': ['reading', 'review'] }],
      w: [{ w: ['overlay'] }],
    },
  },
})
