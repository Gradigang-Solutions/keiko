const presses = new WeakSet<Event>()
const handlers: (() => void)[] = []

export const isBack = (event: Event) => presses.has(event)

function pressEscape() {
  const press = new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  })
  presses.add(press)
  ;(document.activeElement ?? document.body).dispatchEvent(press)
}

export function pressBack(open: string, otherwise: () => void) {
  const top = [...document.querySelectorAll(open)].at(-1)
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  setTimeout(() => {
    if (!top) otherwise()
    else if (top.isConnected && top.matches(open)) pressEscape()
  })
}

export function onBack(handler: () => void): () => void {
  handlers.push(handler)
  return () => {
    handlers.splice(handlers.indexOf(handler), 1)
  }
}

export function runBack(): boolean {
  const handler = handlers.at(-1)
  handler?.()
  return handler !== undefined
}
