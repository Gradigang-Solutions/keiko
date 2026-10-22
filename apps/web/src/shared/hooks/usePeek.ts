import { useEffect, useRef, useState, type PointerEvent } from 'react'

const UNPEEK_DELAY = 50
const FADE = 120

export interface Peek {
  shown: boolean
  leaving: boolean
  hold: (event: PointerEvent) => void
  release: (event: PointerEvent) => void
  hide: () => void
  rest: () => void
}

export function usePeek(): Peek {
  const [state, setState] = useState<'hidden' | 'shown' | 'leaving'>('hidden')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wake = useRef<((event: globalThis.PointerEvent) => void) | null>(null)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      if (wake.current) window.removeEventListener('pointermove', wake.current)
    },
    [],
  )
  const schedule = (run: () => void, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(run, delay)
  }
  const leave = () => {
    setState('leaving')
    schedule(() => setState('hidden'), FADE)
  }
  return {
    shown: state !== 'hidden',
    leaving: state === 'leaving',
    hold: (event) => {
      if (event.pointerType !== 'mouse' || wake.current) return
      clearTimeout(timer.current)
      setState('shown')
    },
    release: (event) => {
      if (event.pointerType === 'mouse' && state === 'shown') schedule(leave, UNPEEK_DELAY)
    },
    hide: () => {
      if (state === 'hidden') clearTimeout(timer.current)
      else leave()
    },
    // After the panel is closed, the toggle under the pointer doesn't peek until the pointer moves off it.
    rest: () => {
      clearTimeout(timer.current)
      setState('hidden')
      if (wake.current) return
      const listener = (event: globalThis.PointerEvent) => {
        if (event.target instanceof Element && event.target.closest('[data-peek-toggle]')) return
        window.removeEventListener('pointermove', listener)
        wake.current = null
      }
      wake.current = listener
      window.addEventListener('pointermove', listener)
    },
  }
}
