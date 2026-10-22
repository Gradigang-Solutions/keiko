import { useMemo } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useMedia } from '@/lib/files/useMedia'
import { useQuery } from '@/lib/read/useQuery'
import { renderFaces, type CardFaces } from './renderFaces'

export function useCardFaces(cardId: string | null, scope: string): CardFaces | null | undefined {
  const read = useQuery('card.face.get', cardId ? { cardId } : null, [], true)
  const { resolve: media, version } = useMedia()
  const playLabel = useT()('card.playSound')
  return useMemo(
    () => (read ? renderFaces(read, scope, media, playLabel) : read),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
    [read, scope, version, playLabel],
  )
}
