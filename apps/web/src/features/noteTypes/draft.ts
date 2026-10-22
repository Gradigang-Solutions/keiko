import type { NoteType } from '@keiko/core'

export type Side = 'front' | 'back' | 'styling'

export interface Draft {
  templates: Record<string, { front: string; back: string }>
  css: string
}

export const draftOf = (type: NoteType): Draft => ({
  templates: Object.fromEntries(
    type.templates.map((template) => [template.id, { front: template.front, back: template.back }]),
  ),
  css: type.css,
})

/** The `noteType.update` params that would save the draft. */
export const changesOf = (type: NoteType, draft: Draft) => ({
  noteTypeId: type.id,
  ...(draft.css === type.css ? {} : { css: draft.css }),
  templates: type.templates
    .filter((template) => {
      const face = draft.templates[template.id]!
      return face.front !== template.front || face.back !== template.back
    })
    .map((template) => ({ template: template.name, ...draft.templates[template.id]! })),
})

export type DraftChanges = ReturnType<typeof changesOf>

/** The note type as the draft would make it, for the preview. */
export const editedType = <T extends NoteType>(type: T, edited: Draft): T => ({
  ...type,
  css: edited.css,
  templates: type.templates.map((template) => ({
    ...template,
    ...edited.templates[template.id],
  })),
})

/** The draft with one side of one card (or the styling) changed. */
export const withEdit = (base: Draft, side: Side, templateId: string, next: string): Draft => {
  if (side === 'styling') return { ...base, css: next }
  const face = { ...base.templates[templateId]!, [side]: next }
  return { ...base, templates: { ...base.templates, [templateId]: face } }
}
