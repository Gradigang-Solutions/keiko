import { ExternalLink } from 'lucide-react'
import type { MaterialOf } from '../../hooks/useMaterialItem'

export function LinkMaterial({ material }: { material: MaterialOf<'link'> }) {
  if (!material.url) return null
  return (
    <a
      href={material.url}
      target="_blank"
      rel="noreferrer noopener"
      className="flex items-center gap-2 text-lead text-brand-text hover:underline"
    >
      <ExternalLink className="size-4" />
      {material.url}
    </a>
  )
}
