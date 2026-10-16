import { useEffect } from 'react'

/** Shows how far a sound has played on its button's ring, and whether it's playing. */
function show(audio: HTMLAudioElement) {
  const sound = audio.closest<HTMLElement>('.keiko-sound')
  if (!sound) return
  sound.dataset['playing'] = String(!audio.paused && !audio.ended)
  const share = audio.duration > 0 && !audio.ended ? audio.currentTime / audio.duration : 0
  sound.style.setProperty('--progress', String(share))
}

/**
 * Plays a card's sounds from their buttons (`keiko-sound`, drawn by `packages/markdown`): a press
 * plays the sound, from the start once it has ended, or pauses it; playing one stops any other,
 * as Anki does. Each button shows whether its sound plays and, on its ring, how far it is, however
 * the sound was started (autoplay too). Listens on `element`, so content drawn again in it keeps
 * working.
 */
export function useSoundButtons(element: HTMLElement | null) {
  useEffect(() => {
    if (!element) return
    let frame = 0
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element).closest('.keiko-sound-play')
      const audio = button?.parentElement?.querySelector('audio')
      if (!audio) return
      if (!audio.paused && !audio.ended) {
        audio.pause()
        return
      }
      for (const other of document.querySelectorAll('audio')) if (other !== audio) other.pause()
      if (audio.ended) audio.currentTime = 0
      // A sound that can't play (a file that won't decode) leaves its button as it was.
      audio.play().catch(() => show(audio))
    }
    // Media events don't bubble: caught on the way down instead.
    const onMedia = (event: Event) => {
      const audio = event.target
      if (!(audio instanceof HTMLAudioElement)) return
      show(audio)
      cancelAnimationFrame(frame)
      if (event.type !== 'playing') return
      // The ring follows each frame while it plays (`timeupdate` comes a few times a second).
      const follow = () => {
        show(audio)
        if (!audio.paused && !audio.ended) frame = requestAnimationFrame(follow)
      }
      frame = requestAnimationFrame(follow)
    }
    const media = ['playing', 'pause', 'ended', 'emptied'] as const
    element.addEventListener('click', onClick)
    for (const type of media) element.addEventListener(type, onMedia, true)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('click', onClick)
      for (const type of media) element.removeEventListener(type, onMedia, true)
    }
  }, [element])
}
