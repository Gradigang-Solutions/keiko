import { useEffect, useRef } from 'react'
import { keysOf } from '@/shared/lib/keyNames'

interface Recorder {
  keys: (keys: string) => unknown
  cancel: () => unknown
  /** Backspace: the default keys back. Without it, Backspace is a key like any other. */
  reset?: () => unknown
}

/**
 * While `on`, every key goes to the recorder, none to the screen: Escape cancels, a key with its
 * modifiers is recorded (a modifier alone waits for its key). While a returned promise runs, keys
 * are swallowed.
 */
export function useKeyRecorder(on: boolean, recorder: Recorder) {
  const latest = useRef(recorder)
  latest.current = recorder
  useEffect(() => {
    if (!on) return
    let saving = false
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (saving) return
      const { keys, cancel, reset } = latest.current
      let work: unknown
      if (event.key === 'Escape') work = cancel()
      else if (event.key === 'Backspace' && reset) work = reset()
      else {
        const pressed = keysOf(event)
        if (!pressed) return
        work = keys(pressed)
      }
      if (work instanceof Promise) {
        saving = true
        const done = () => {
          saving = false
        }
        work.then(done, done)
      }
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [on])
}
