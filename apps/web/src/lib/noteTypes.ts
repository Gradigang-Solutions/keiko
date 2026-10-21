import { builtInNoteTypeIds } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import { useT } from './language'

/** A note type's name: built-in ones in the interface's language. */
export function useNoteTypeName(): (type: {
  id: string
  name: string
  builtIn: boolean
}) => string {
  const t = useT()
  return (type) =>
    type.builtIn && builtInNoteTypeIds.has(type.id)
      ? t(`noteType.${type.id}` as MessageKey)
      : type.name
}
