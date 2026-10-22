export const isApple =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** Bindings are written for left to right ("ArrowLeft" is previous); right to left, the other key means the same. */
export function physicalKeys(keys: string, direction: 'ltr' | 'rtl'): string {
  if (direction === 'ltr') return keys
  return keys.replace(/Arrow(Left|Right)/, (_, side: string) =>
    side === 'Left' ? 'ArrowRight' : 'ArrowLeft',
  )
}
