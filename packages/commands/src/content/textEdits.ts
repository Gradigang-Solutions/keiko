import { CommandError } from '../errors.ts'

export interface TextEdit {
  find: string
  replace: string
}

const times = (text: string, part: string) => text.split(part).length - 1

function alreadyMade(texts: readonly string[], { find, replace }: TextEdit): boolean {
  if (replace === '' || !texts.some((text) => text.includes(replace))) return false
  const left = replace.includes(find) ? texts.flatMap((text) => text.split(replace)) : texts
  return !left.some((text) => text.includes(find))
}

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
