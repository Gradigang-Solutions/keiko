/** Anki's pause between two sounds of one side. */
const PAUSE_MS = 600

const ended = (sound: HTMLAudioElement, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    sound.addEventListener('ended', () => resolve(), { once: true, signal })
  })

const pause = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, PAUSE_MS)
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  })

export async function playSounds(
  sounds: readonly HTMLAudioElement[],
  signal: AbortSignal,
  onPlayed: (sound: HTMLAudioElement) => void,
) {
  for (const sound of sounds) {
    if (signal.aborted) return
    const end = ended(sound, signal)
    sound.currentTime = 0
    try {
      await sound.play()
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      // Refused before a tap, or stopped while starting: not played, still due.
      if (name === 'NotAllowedError' || name === 'AbortError') return
      // Unplayable (missing file, unsupported format): skipped, now and on reveal.
      onPlayed(sound)
      continue
    }
    onPlayed(sound)
    await end
    await pause(signal)
  }
}
