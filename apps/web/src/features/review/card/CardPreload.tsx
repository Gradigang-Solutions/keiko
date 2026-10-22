import { useEffect } from 'react'
import { useCardFaces } from '@/components/cards/face/useCardFaces'
import { reviewCardScope } from './CardSides'

/** Kept referenced so the browser keeps them decoded; the oldest go first. */
const decoded = new Map<string, HTMLImageElement>()
const DECODED = 24

function decodePictures(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  for (const element of template.content.querySelectorAll('img')) {
    const src = element.getAttribute('src')
    if (!src || decoded.has(src)) continue
    const image = new Image()
    image.src = src
    image.decode().catch(() => decoded.delete(src))
    decoded.set(src, image)
    if (decoded.size > DECODED) decoded.delete(decoded.keys().next().value!)
  }
}

/** Renders a card ahead of its turn, so its faces and pictures are ready when it shows. */
export function CardPreload({ cardId }: { cardId: string }) {
  const faces = useCardFaces(cardId, reviewCardScope)
  useEffect(() => {
    if (!faces) return
    decodePictures(faces.front)
    decodePictures(faces.back)
  }, [faces])
  return null
}
