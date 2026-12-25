const SLACK = 1

const nameOf = (element: Element) =>
  [element.tagName.toLowerCase(), ...element.classList]
    .filter((part) => part !== 'card-face')
    .slice(0, 2)
    .join('.')

function scrolls(element: Element, face: Element): boolean {
  for (let at = element.parentElement; at && at !== face; at = at.parentElement)
    if (getComputedStyle(at).overflowX !== 'visible') return true
  return false
}

export function cutOffIn(screen: Element): string[] {
  const cut = new Set<string>()
  for (const face of screen.querySelectorAll('.card-face')) {
    const edge = face.parentElement!.getBoundingClientRect()
    for (const element of [face, ...face.querySelectorAll('*')]) {
      if (element.parentElement?.closest('svg') || element.closest('.katex')) continue
      const box = element.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      const past = Math.max(
        edge.left - box.left,
        box.right - edge.right,
        edge.top - box.top,
        box.bottom - edge.bottom,
      )
      if (past > SLACK && !scrolls(element, face)) cut.add(nameOf(element))
    }
  }
  return [...cut]
}
