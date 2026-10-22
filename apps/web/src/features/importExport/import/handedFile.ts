export const ANKI_TYPES = '.apkg,.colpkg'

/** A file can't be a command param, so it waits here for the dialog `ui.import.open` opens. */
let handed: File | null = null
export const handImportFile = (file: File) => {
  handed = file
}

export const hasHandedFile = () => handed !== null

export function takeHandedFile(): File | null {
  const file = handed
  handed = null
  return file
}

/** Browsers open the picker only soon after a click or key press: false when it can't. */
export function chooseFile(onChosen: () => void): boolean {
  if (navigator.userActivation && !navigator.userActivation.isActive) return false
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = ANKI_TYPES
  input.hidden = true
  const done = () => input.remove()
  input.addEventListener('cancel', done)
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    done()
    if (!file) return
    handImportFile(file)
    onChosen()
  })
  document.body.append(input)
  input.click()
  return true
}
