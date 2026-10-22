import { clozeFieldNames, templateFieldNames, type NoteType } from '@keiko/core'

const names = (face: string) => [...templateFieldNames(face), ...clozeFieldNames(face)]

/** Each card side that shows the field, in the type's card order. */
export function fieldUses(
  templates: NoteType['templates'],
  field: string,
): { card: string; side: 'front' | 'back' }[] {
  const uses: { card: string; side: 'front' | 'back' }[] = []
  for (const template of templates) {
    if (names(template.front).includes(field)) uses.push({ card: template.name, side: 'front' })
    if (names(template.back).includes(field)) uses.push({ card: template.name, side: 'back' })
  }
  return uses
}
