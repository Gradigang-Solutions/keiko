const openAs = (roles: string[], but = '') =>
  roles.map((role) => `[role="${role}"][data-state="open"]${but}`).join()

export const OPEN_WINDOW = openAs(['dialog', 'alertdialog', 'menu', 'listbox'])
const HOLDING = openAs(['dialog', 'alertdialog'], ':not([data-holds="nothing"])')
const SAVING_MS = 1_000
const LOOK_MS = 50

const editors = new Set<object>()
const saves = new Set<Promise<unknown>>()
const byItself = new Set<string>()

export function holdWork(): () => void {
  const editor = {}
  editors.add(editor)
  return () => void editors.delete(editor)
}

export function whileSaving<T>(save: Promise<T>): Promise<T> {
  saves.add(save)
  const over = () => void saves.delete(save)
  save.then(over, over)
  return save
}

export async function runByItself<T>(commandId: string, run: () => Promise<T>): Promise<T> {
  byItself.add(commandId)
  try {
    return await run()
  } finally {
    byItself.delete(commandId)
  }
}

export const runsByItself = (commandId: string) => byItself.has(commandId)

export async function workIsOpen(running: ReadonlySet<number>): Promise<boolean> {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  const editing = () => editors.size > 0 || document.querySelector(HOLDING) !== null
  const saving = () => saves.size > 0 || running.size > 0
  const until = performance.now() + SAVING_MS
  do await new Promise((resolve) => setTimeout(resolve, LOOK_MS))
  while (!editing() && saving() && performance.now() < until)
  return editing() || saving()
}
