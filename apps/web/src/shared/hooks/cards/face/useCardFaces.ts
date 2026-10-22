import { useMemo } from 'react'
import { useT } from '../../i18n/useT'
import { useMedia } from '../../useMedia'
import { useQuery } from '../../read/useQuery'
import { renderFaces, type CardFaces } from '@/shared/lib/cards/face/renderFaces'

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
