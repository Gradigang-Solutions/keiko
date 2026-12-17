import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'

const sizes = { mark: 'size-mark text-caption', bar: 'size-8 text-ui' }

export function Avatar({
  name,
  image,
  size = 'mark',
}: {
  name: string
  image: string | null | undefined
  size?: keyof typeof sizes
}) {
  const [failed, setFailed] = useState<string | null>(null)
  return image && failed !== image ? (
    <img
      src={image}
      alt=""
      className={cn(sizes[size], 'shrink-0 rounded-full')}
      onError={() => setFailed(image)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        sizes[size],
        'flex shrink-0 items-center justify-center rounded-full bg-brand-soft-2 font-semibold text-brand-text',
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
