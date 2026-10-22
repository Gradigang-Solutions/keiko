import { EmptyNote } from '@/components/feedback/EmptyNote'
import { useT } from '@/lib/i18n/useT'
import { useFileUrl } from '../useFileUrl'

export function ImageMaterial({
  material,
}: {
  material: { title: string; blobId: string | null }
}) {
  const t = useT()
  const url = useFileUrl(material.blobId)
  if (url === undefined) return null
  if (url === null) return <EmptyNote align="start">{t('material.unavailable')}</EmptyNote>
  return <img src={url} alt={material.title} className="max-w-full rounded-lg border border-line" />
}
