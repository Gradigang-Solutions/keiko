import { useEffect } from 'react'

function show(audio: HTMLAudioElement) {
  const sound = audio.closest<HTMLElement>('.keiko-sound')
  if (!sound) return
  sound.dataset['playing'] = String(!audio.paused && !audio.ended)
  const share = audio.duration > 0 && !audio.ended ? audio.currentTime / audio.duration : 0
  sound.style.setProperty('--progress', String(share))
}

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
      // Each frame: `timeupdate` comes only a few times a second.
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
