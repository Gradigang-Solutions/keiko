import { useMemo } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMedia } from '@/shared/hooks/media/useMedia'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { renderFaces, type CardFaces } from '../lib/face/renderFaces'

export function useCardFaces(cardId: string | null, scope: string): CardFaces | null | undefined {
  const read = useQuery('card.face.get', cardId ? { cardId } : null, [], true)
  const { resolve: media } = useMedia()
  const playLabel = useT()('card.playSound')
  return useMemo(
    () => (read ? renderFaces(read, scope, media, playLabel) : read),
    [read, scope, media, playLabel],
  )
}
