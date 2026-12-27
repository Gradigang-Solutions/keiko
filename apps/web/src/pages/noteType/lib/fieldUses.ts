import { clozeFieldNames, templateFieldNames, type NoteType } from '@keiko/core'

const names = (face: string) => new Set([...templateFieldNames(face), ...clozeFieldNames(face)])

export function fieldUses(
  templates: NoteType['templates'],
  field: string,
): { card: string; side: 'front' | 'back' }[] {
  const uses: { card: string; side: 'front' | 'back' }[] = []
  for (const template of templates) {
    if (names(template.front).has(field)) uses.push({ card: template.name, side: 'front' })
    if (names(template.back).has(field)) uses.push({ card: template.name, side: 'back' })
  }
  return uses
}
