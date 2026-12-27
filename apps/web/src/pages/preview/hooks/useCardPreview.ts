import { useEffect, useState } from 'react'
import { cutOffIn } from '../lib/cutOff'
import { allowNoInlineScript, readPreview, type PreviewState } from '../lib/previewLink'

const DRAWN_MS = 10_000
const NONE: ReadonlyMap<string, string[]> = new Map()

const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function reload() {
  delete document.body.dataset['ready']
  location.reload()
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

async function drawn() {
  await nextFrame()
  await nextFrame()
  await document.fonts.ready
  await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)))
  await nextFrame()
}

const cutOff = () =>
  new Map(
    [...document.querySelectorAll('[data-screen]')].map((screen) => [
      screen.getAttribute('data-screen')!,
      cutOffIn(screen),
    ]),
  )

export function useCardPreview(): { state: PreviewState; cut: ReadonlyMap<string, string[]> } {
  const [state, setState] = useState<PreviewState>({ step: 'loading' })
  const [cut, setCut] = useState<ReadonlyMap<string, string[]> | null>(null)
  useEffect(() => {
    allowNoInlineScript()
    readPreview(location.hash.slice(1)).then(setState, () => setState({ step: 'failed' }))
    window.addEventListener('hashchange', reload)
    return () => window.removeEventListener('hashchange', reload)
  }, [])
  // react-doctor-disable-next-line react-doctor/no-set-state-after-await-in-effect -- the page is mounted until it closes
  useEffect(() => {
    if (state.step === 'loading') return
    void Promise.race([drawn(), after(DRAWN_MS)]).then(() => setCut(cutOff()))
  }, [state])
  useEffect(() => {
    if (cut && state.step !== 'loading') document.body.dataset['ready'] = state.step
  }, [cut, state])
  return { state, cut: cut ?? NONE }
}
