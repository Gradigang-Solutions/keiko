import { useT } from './language'

/** A note type's name: built-in ones in the interface's language. */
export function useNoteTypeName(): (type: {
  id: string
  name: string
  builtIn: boolean
}) => string {
  const t = useT()
  return (type) =>
    type.builtIn && (type.id === 'basic' || type.id === 'basicReverse' || type.id === 'cloze')
      ? t(`noteType.${type.id}`)
      : type.name
}
