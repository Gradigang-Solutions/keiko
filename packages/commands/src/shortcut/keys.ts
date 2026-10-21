const MODIFIERS = ['Mod', 'Ctrl', 'Alt', 'Shift'] as const

/** `shift+mod+z` → `Mod+Shift+Z`; `Mod` is ⌘ on Apple platforms and Ctrl elsewhere. */
export function normalizeKeys(keys: string): string | null {
  const parts = keys.split('+').map((part) => part.trim())
  const modifiers = new Set<string>()
  let key: string | null = null
  for (const part of parts) {
    const modifier = MODIFIERS.find((m) => m.toLowerCase() === part.toLowerCase())
    if (modifier) {
      if (modifiers.has(modifier)) return null
      modifiers.add(modifier)
    } else if (part && key === null) {
      key = part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1)
    } else {
      return null
    }
  }
  if (key === null) return null
  return [...MODIFIERS.filter((m) => modifiers.has(m)), key].join('+')
}
