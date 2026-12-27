import { useEffect, useRef, type RefObject } from 'react'

/** Anki's pause between two sounds of one side. */
const PAUSE_MS = 600

/**
 * A sound already played on this showing isn't played again (a back repeating its front, a redraw
 * as files resolve). One the browser refuses before a tap plays on reveal.
 */
export function useAutoplay({
  enabled,
  showing,
  revealed,
  question,
  answer,
  html,
}: {
  enabled: boolean
  showing: string
  revealed: boolean
  question: RefObject<HTMLElement | null>
  answer: RefObject<HTMLElement | null>
  html: string
}) {
  const played = useRef({ showing, sources: new Set<string>() })

  useEffect(() => {
    if (played.current.showing !== showing) played.current = { showing, sources: new Set() }
    if (!enabled) return
    // On reveal the question's sounds come first: one refused before a tap plays now.
    const roots = revealed ? [question.current, answer.current] : [question.current]
    const sounds = roots
      .flatMap((root) => (root ? [...root.querySelectorAll('audio')] : []))
      .filter((sound) => sound.src && !played.current.sources.has(sound.src))
    if (sounds.length === 0) return
    const stop = new AbortController()
    const { signal } = stop
    let timer: ReturnType<typeof setTimeout> | undefined
    const playFrom = (i: number) => {
      const sound = sounds[i]
      if (signal.aborted || !sound) return
      const next = () => {
        timer = setTimeout(() => playFrom(i + 1), PAUSE_MS)
      }
      sound.addEventListener('ended', next, { once: true, signal })
      sound.currentTime = 0
      sound
        .play()
        .then(() => played.current.sources.add(sound.src))
        .catch((error: unknown) => {
          sound.removeEventListener('ended', next)
          const name = error instanceof DOMException ? error.name : ''
          if (name === 'NotAllowedError') {
            stop.abort()
            return
          }
          // Stopped while starting: not played, still due.
          if (name === 'AbortError') return
          // Unplayable (missing file, unsupported format): skipped, now and on reveal.
          played.current.sources.add(sound.src)
          playFrom(i + 1)
        })
    }
    playFrom(0)
    return () => {
      stop.abort()
      clearTimeout(timer)
      for (const sound of sounds) sound.pause()
    }
  }, [enabled, showing, revealed, html, question, answer])
}
