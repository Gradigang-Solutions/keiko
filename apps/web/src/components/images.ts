import { useEffect } from 'react'

/** What a card's picture is, for the dark theme: a drawing on white (or clear), or a photo. */
type ImageKind = 'diagram' | 'photo'

/** Kinds found, by address: a picture is looked at once. */
const kinds = new Map<string, ImageKind | null>()

/** The longest side a picture is sampled at, keeping its proportions. */
const SAMPLE = 64

/**
 * A drawing on white or on nothing (a stroke order, a chart, a scan): mostly blank (near-white or
 * clear), with few strong colours. Null when it can't be read (a picture from another site the
 * browser won't let the page read).
 */
function kindOf(image: HTMLImageElement): ImageKind | null {
  const scale = SAMPLE / Math.max(image.naturalWidth, image.naturalHeight)
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  let data: Uint8ClampedArray
  try {
    context.drawImage(image, 0, 0, width, height)
    data = context.getImageData(0, 0, width, height).data
  } catch {
    return null
  }
  const pixels = width * height
  let blank = 0
  let colourful = 0
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!]
    if (a < 32 || Math.min(r, g, b) >= 224) blank++
    else if (Math.max(r, g, b) - Math.min(r, g, b) > 64) colourful++
  }
  return blank >= pixels * 0.5 && colourful <= pixels * 0.2 ? 'diagram' : 'photo'
}

function mark(image: HTMLImageElement) {
  if (!image.hasAttribute('data-fit') || !image.complete || image.naturalWidth === 0) return
  const source = image.currentSrc || image.src
  if (!kinds.has(source)) kinds.set(source, kindOf(image))
  const kind = kinds.get(source)
  if (kind) image.dataset['kind'] = kind
  else delete image.dataset['kind']
}

/**
 * Says what each picture of a card is (`data-kind`), so the dark theme can turn a drawing on white
 * light on dark and dim a photo (`card.css`). Only pictures whose card fits its colours to the
 * theme (`data-fit`, drawn by `packages/markdown`) are looked at; `html` is what's drawn, looked
 * at again when it changes.
 */
export function useImageKinds(element: HTMLElement | null, html: string) {
  useEffect(() => {
    if (!element) return
    for (const image of element.querySelectorAll('img')) mark(image)
    // `load` doesn't bubble: caught on the way down instead.
    const onLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement) mark(event.target)
    }
    element.addEventListener('load', onLoad, true)
    return () => element.removeEventListener('load', onLoad, true)
  }, [element, html])
}
