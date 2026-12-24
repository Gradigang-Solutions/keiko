import { useEffect, useState } from 'react'
import { allowNoInlineScript, readPreview, type PreviewState } from '../lib/previewLink'

const DRAWN_MS = 10_000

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

export function useCardPreview(): PreviewState {
  const [state, setState] = useState<PreviewState>({ step: 'loading' })
  useEffect(() => {
    allowNoInlineScript()
    readPreview(location.hash.slice(1)).then(setState, () => setState({ step: 'failed' }))
    window.addEventListener('hashchange', reload)
    return () => window.removeEventListener('hashchange', reload)
  }, [])
  useEffect(() => {
    if (state.step === 'loading') return
    void Promise.race([drawn(), after(DRAWN_MS)]).then(
      () => (document.body.dataset['ready'] = state.step),
    )
  }, [state])
  return state
}
