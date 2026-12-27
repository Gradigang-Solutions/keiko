import type { KeyboardEvent } from 'react'

const COMPOSING_KEY = 229

export const composing = (event: KeyboardEvent) =>
  event.nativeEvent.isComposing || event.keyCode === COMPOSING_KEY
