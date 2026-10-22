import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import type { ViewedDocument } from '../lib/types'

type MaterialDetail = NonNullable<ReturnType<typeof useMaterialItem>>['material']
export type MaterialOf<K extends MaterialDetail['kind']> = Extract<MaterialDetail, { kind: K }>

/** Undefined while loading, null when missing; a stored PDF opens in the viewer. */
export function useMaterialItem(materialId: string) {
  const material = useQueryOrNull('topic.material.get', { materialId, text: false })
  if (!material) return material
  const document: ViewedDocument | null =
    material.kind === 'document' && material.blobId
      ? {
          id: material.id,
          topicId: material.topicId,
          title: material.title,
          blobId: material.blobId,
        }
      : null
  return { material, document }
}
