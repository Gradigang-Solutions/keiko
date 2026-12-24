import type { ComponentProps } from 'react'
import { useMedia } from '@/shared/hooks/media/useMedia'
import { MarkdownView } from '@/shared/ui/MarkdownView'

export function NoteField({
  files,
  className = '[&_img]:max-h-48',
  ...view
}: Omit<ComponentProps<typeof MarkdownView>, 'media'> & {
  files?: Readonly<Record<string, string>> | undefined
}) {
  const media = useMedia(files)
  return <MarkdownView {...view} media={media} className={className} />
}
