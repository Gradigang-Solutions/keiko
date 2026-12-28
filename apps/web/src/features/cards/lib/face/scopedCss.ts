import { themeColors as fitColors, type ColorFit } from '@keiko/markdown'

/**
 * Anki's default `.card` style (every version since 2.1): dropped, an imported card takes
 * Keiko's look. A value someone chose stays.
 */
const ankiDefaults: Record<string, string> = {
  'font-family': 'arial',
  'font-size': '20px',
  'line-height': '1.5',
  'text-align': 'center',
}

const PX_PER_UNIT = { px: 1, pt: 4 / 3, rem: 16 }
const LARGE_PX = 28
const CQI_PER_PX_PAST_LARGE = 0.045
const NARROW_CARD_PX = 400

function fittedSize(size: string): string | null {
  const [, number, unit] = /^([\d.]+)(px|pt|rem)$/.exec(size.trim().toLowerCase()) ?? []
  if (number === undefined) return null
  const px = Number(number) * PX_PER_UNIT[unit as keyof typeof PX_PER_UNIT]
  const past = px - LARGE_PX
  const fitted =
    past > 0
      ? `min(${px}px, ${LARGE_PX}px + ${Number((past * CQI_PER_PX_PAST_LARGE).toFixed(3))}cqi)`
      : `${px}px`
  return `calc(${fitted} * var(--card-scale))`
}

function yieldSidePadding(style: CSSStyleDeclaration) {
  if (style.backgroundColor || style.backgroundImage) return
  for (const property of ['padding-left', 'padding-right']) {
    const padding = style.getPropertyValue(property)
    if (!/^[\d.]+(px|pt|em|rem)$/.test(padding) || Number.parseFloat(padding) === 0) continue
    style.setProperty(
      property,
      `clamp(0px, 100cqi - ${NARROW_CARD_PX}px, ${padding})`,
      style.getPropertyPriority(property),
    )
  }
}

function withoutAnkiDefaults(rules: CSSRuleList, remove: (index: number) => void, fit: ColorFit) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]
    if (rule instanceof CSSGroupingRule) {
      withoutAnkiDefaults(rule.cssRules, (index) => rule.deleteRule(index), fit)
      if (rule.cssRules.length === 0) remove(i)
      continue
    }
    if (!(rule instanceof CSSStyleRule)) continue
    if (rule.selectorText === '.card') {
      for (const [property, value] of Object.entries(ankiDefaults)) {
        if (rule.style.getPropertyValue(property).trim().toLowerCase() === value)
          rule.style.removeProperty(property)
      }
      const size = fittedSize(rule.style.getPropertyValue('font-size'))
      if (size)
        rule.style.setProperty('font-size', size, rule.style.getPropertyPriority('font-size'))
    }
    const { style } = rule
    if (fit.paper || fit.text) {
      fitColors(
        {
          get: (property) => style.getPropertyValue(property).trim(),
          set: (property, value) =>
            style.setProperty(property, value, style.getPropertyPriority(property)),
          remove: (property) => style.removeProperty(property),
        },
        fit,
      )
    }
    if (rule.selectorText === '.card') yieldSidePadding(style)
    if (rule.style.length === 0) remove(i)
  }
}

const sourceUrl = /url\(\s*(['"]?)(.*?)\1\s*\)/g

function fontFace(rule: CSSFontFaceRule, media: (name: string) => string | null): string | null {
  let missing = false
  const text = rule.cssText.replace(sourceUrl, (whole, _quote: string, src: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return whole
    let name = src
    try {
      name = decodeURIComponent(src)
    } catch {
      // Not encoded: the name as written.
    }
    const url = media(name)
    if (!url) missing = true
    return url ? `url("${url}")` : whole
  })
  return missing ? null : text
}

/**
 * Inside `@scope` a rule never matches the scoping element, so the face with Anki's
 * classes sits in it. Fonts stay outside: `@scope` can't hold them.
 */
export function scopedCss(
  css: string,
  scope: string,
  fit: ColorFit,
  media: (name: string) => string | null,
): string {
  if (!css.trim()) return ''
  const sheet = new CSSStyleSheet()
  // A rule at a time, as the browser serialises them: a stray `}` can't escape the scope.
  sheet.replaceSync(css)
  withoutAnkiDefaults(sheet.cssRules, (index) => sheet.deleteRule(index), fit)
  const fonts: string[] = []
  const rules: string[] = []
  for (const rule of sheet.cssRules) {
    if (rule instanceof CSSFontFaceRule) {
      const font = fontFace(rule, media)
      if (font) fonts.push(font)
    } else rules.push(rule.cssText)
  }
  const scoped = rules.length > 0 ? `@scope (.${scope}) {\n${rules.join('\n')}\n}` : ''
  return [...fonts, scoped].filter(Boolean).join('\n')
}
