import { useEffect, useState } from 'react'
import { allowNoInlineScript, readPreview, type PreviewState } from '../lib/previewLink'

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
  }, [])
  useEffect(() => {
    if (state.step === 'loading') return
    void drawn().then(() => (document.body.dataset['ready'] = state.step))
  }, [state])
  return state
}
