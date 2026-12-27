import { useEffect, useRef, type RefObject } from 'react'
import { playSounds } from '../lib/playSounds'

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
    const { sources } = played.current
    void playSounds(sounds, stop.signal, (sound) => sources.add(sound.src))
    return () => {
      stop.abort()
      for (const sound of sounds) sound.pause()
    }
  }, [enabled, showing, revealed, html, question, answer])
}
