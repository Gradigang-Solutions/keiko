import type { MaterialKind } from '@keiko/core'

export const MATERIAL_TYPES = 'application/pdf,image/*,.md,.markdown,.txt,text/plain,text/markdown'

export function kindOf(file: File): MaterialKind | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'document'
  if (file.type.startsWith('image/')) return 'image'
  if (/^text\/(markdown|plain)$/.test(file.type) || /\.(md|markdown|txt)$/i.test(file.name))
    return 'note'
  return null
}

export const titleOf = (file: File) => file.name.replace(/\.[^.]+$/, '') || file.name

export function isWebUrl(text: string) {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}
