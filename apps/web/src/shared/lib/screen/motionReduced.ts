export const motionReduced = () =>
  'reduceMotion' in document.documentElement.dataset ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
