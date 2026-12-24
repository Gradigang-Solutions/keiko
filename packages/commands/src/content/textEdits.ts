import { CommandError } from '../errors.ts'

export interface TextEdit {
  find: string
  replace: string
}

const times = (text: string, part: string) => text.split(part).length - 1

const alreadyMade = (texts: readonly string[], { find, replace }: TextEdit) =>
  replace.includes(find) &&
  texts.some((text) => text.includes(replace)) &&
  !texts.some((text) => text.split(replace).some((rest) => rest.includes(find)))

export function editedTexts(texts: readonly string[], edit: TextEdit, where: string): string[] {
  if (alreadyMade(texts, edit)) return [...texts]
  const found = texts.reduce((sum, text) => sum + times(text, edit.find), 0)
  const quoted = JSON.stringify(edit.find.slice(0, 80))
  if (found === 0) throw new CommandError('failed', `${quoted} is not in ${where}`)
  if (found > 1)
    throw new CommandError(
      'failed',
      `${quoted} is ${found} times in ${where}: give more of the text around it`,
    )
  return texts.map((text) => text.split(edit.find).join(edit.replace))
}
