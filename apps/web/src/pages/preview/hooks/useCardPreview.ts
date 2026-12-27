import { useEffect, useState } from 'react'
import { cutOffIn } from '../lib/cutOff'
import {
  allowNoInlineScript,
  readPreview,
  withFileUrls,
  type PreviewState,
} from '../lib/previewLink'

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
    let live = true
    const urls: string[] = []
    const urlOf = (file: Blob) => {
      const url = URL.createObjectURL(file)
      urls.push(url)
      return url
    }
    readPreview(location.hash.slice(1))
      .then((read) => live && setState(withFileUrls(read, urlOf)))
      .catch(() => live && setState({ step: 'failed' }))
    window.addEventListener('hashchange', reload)
    return () => {
      live = false
      window.removeEventListener('hashchange', reload)
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [])
  useEffect(() => {
    if (state.step === 'loading') return
    let live = true
    void Promise.race([drawn(), after(DRAWN_MS)]).then(() => {
      if (live) setCut(cutOff())
    })
    return () => {
      live = false
    }
  }, [state])
  useEffect(() => {
    if (cut && state.step !== 'loading') document.body.dataset['ready'] = state.step
  }, [cut, state])
  return { state, cut: cut ?? NONE }
}
