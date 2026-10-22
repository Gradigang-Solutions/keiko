interface Check {
  safeParse(value: unknown): { success: boolean; data?: unknown }
}

export const numberOf =
  (schema: Check, scale = 1) =>
  (text: string) => {
    if (!text.trim()) return null
    const typed = Number(text.replace(',', '.'))
    if (!Number.isFinite(typed)) return null
    // 90 × 0.01 is 0.9, not 0.9000000000000001.
    const value = scale === 1 ? typed : Number((typed * scale).toPrecision(12))
    const checked = schema.safeParse(value)
    return checked.success && checked.data !== null ? checked.data : null
  }

export const listOf =
  (schema: Check, item: (part: string) => unknown = (part) => part) =>
  (text: string) => {
    const parts = text
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
    if (parts.length === 0) return null
    const checked = schema.safeParse(parts.map(item))
    return checked.success && checked.data !== null ? checked.data : null
  }
