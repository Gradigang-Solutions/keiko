import { useEffect, useRef, type RefObject } from 'react'

/** The pause between two sounds of one side, as Anki leaves between them. */
const PAUSE_MS = 600

/**
 * Plays a card's sounds as it's studied (02 §7, `review.autoplayAudio`): the question's as the
 * card shows, then, once revealed, the answer's, each after the one before ends, `PAUSE_MS`
 * apart. A sound already played on this showing isn't played again (a back that repeats its
 * front, or the face drawn again as its files resolve). Moving on stops what's playing. A browser
 * that refuses to play before a tap (a card shown on arrival, on a phone) doesn't then; the
 * reveal, a tap, plays what it refused with the answer's.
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
  /** Each showing of a card (its id and the session's count). */
  showing: string
  revealed: boolean
  /** Where the question is drawn (and the whole back, for a card without an answer line). */
  question: RefObject<HTMLElement | null>
  /** Where the answer is drawn, below its line; null when it isn't. */
  answer: RefObject<HTMLElement | null>
  /** What's drawn: the sounds are looked for again when it changes. */
  html: string
}) {
  const played = useRef({ showing, sources: new Set<string>() })
  if (played.current.showing !== showing) played.current = { showing, sources: new Set() }

  useEffect(() => {
    if (!enabled) return
    const root = (revealed ? answer.current : null) ?? question.current
    if (!root) return
    const sounds = [...root.querySelectorAll('audio')].filter(
      (sound) => sound.src && !played.current.sources.has(sound.src),
    )
    if (sounds.length === 0) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const playFrom = (i: number) => {
      const sound = sounds[i]
      if (stopped || !sound) return
      const next = () => {
        timer = setTimeout(() => playFrom(i + 1), PAUSE_MS)
      }
      sound.addEventListener('ended', next, { once: true })
      sound.currentTime = 0
      sound
        .play()
        // Played once it starts: one the browser refused (before a tap) plays on reveal instead.
        .then(() => played.current.sources.add(sound.src))
        .catch(() => {
          // Refused (no tap yet) or unplayable: the rest wait for the user.
          sound.removeEventListener('ended', next)
          stopped = true
        })
    }
    playFrom(0)
    return () => {
      stopped = true
      clearTimeout(timer)
      for (const sound of sounds) sound.pause()
    }
  }, [enabled, showing, revealed, html, question, answer])
}
