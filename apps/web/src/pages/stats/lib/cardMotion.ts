import type { DropAnimationFunction } from '@dnd-kit/core'

export const CARD_MOTION = { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' }

export const settle: DropAnimationFunction = async ({ active, dragOverlay }) => {
  const { node } = active
  const grid = node.offsetParent?.getBoundingClientRect()
  if (!grid) return
  const x = grid.left + node.offsetLeft - dragOverlay.rect.left
  const y = grid.top + node.offsetTop - dragOverlay.rect.top
  node.style.setProperty('transition', 'none')
  node.style.setProperty('opacity', '0')
  dragOverlay.node.firstElementChild?.animate(
    { boxShadow: '0 0 0 transparent' },
    { ...CARD_MOTION, fill: 'forwards' },
  )
  await dragOverlay.node
    .animate([{ translate: '0 0' }, { translate: `${x}px ${y}px` }], {
      ...CARD_MOTION,
      fill: 'forwards',
    })
    .finished.catch(() => undefined)
  node.style.removeProperty('opacity')
  node.getAnimations()
  node.style.removeProperty('transition')
}
