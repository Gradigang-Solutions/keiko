import { renderMarkdown } from '@keiko/markdown'
import { cn } from '@keiko/ui-web/lib/utils'
import { useMemo } from 'react'
import type { Media } from '@/shared/hooks/media/useMedia'

const sizes = {
  reading: 'font-serif text-reading leading-reading',
  lead: 'font-serif text-lead leading-reading',
  ui: 'text-ui leading-reading',
}

const tones = {
  normal: '',
  strong: 'text-ink-1',
  muted: 'text-ink-3',
  struck: 'text-ink-4 line-through decoration-ink-4/50',
}

export function MarkdownView({
  source,
  size = 'reading',
  tone = 'normal',
  clamp = false,
  media,
  className,
}: {
  source: string
  size?: keyof typeof sizes
  tone?: keyof typeof tones
  clamp?: boolean
  media?: Media
  className?: string
}) {
  const version = media?.version
  const html = useMemo(
    () => renderMarkdown(source, media ? { media: media.resolve } : {}),
    [source, version, media?.own],
  )
  // card.css centres card faces outside Tailwind's layers, so only an inline style wins.
  return (
    <div
      dir="auto"
      className={cn('card-face', sizes[size], tones[tone], clamp && 'line-clamp-5', className)}
      style={{ textAlign: 'start' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
