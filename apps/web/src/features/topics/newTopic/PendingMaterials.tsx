import { FileText, Link2, X } from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'
import { DropZone } from '@/components/forms/DropZone'
import { IconButton } from '@/components/buttons/IconButton'
import { FormField } from '@/components/forms/FormField'
import { AddLinkForm, MATERIAL_TYPES } from '@/features/material'
import { useT } from '@/lib/i18n/useT'

/** Files and links picked before the topic exists; they're added once it's created. */
export function PendingMaterials({
  files,
  links,
  onFiles,
  onLinks,
}: {
  files: File[]
  links: string[]
  onFiles: Dispatch<SetStateAction<File[]>>
  onLinks: Dispatch<SetStateAction<string[]>>
}) {
  const t = useT()
  const entries = [
    ...files.map((file, i) => ({
      key: `f${i}`,
      icon: <FileText className="size-3.5" />,
      text: file.name,
      remove: () => onFiles((current) => current.filter((_, j) => j !== i)),
    })),
    ...links.map((link) => ({
      key: link,
      icon: <Link2 className="size-3.5" />,
      text: link,
      remove: () => onLinks((current) => current.filter((l) => l !== link)),
    })),
  ]
  return (
    <FormField gap="2" label={t('material.section')} hint={t('material.sectionHint')}>
      <DropZone
        accept={MATERIAL_TYPES}
        title={t('topic.dropFiles')}
        detail={t('newTopic.browseFiles')}
        onFiles={(added) => onFiles((current) => [...current, ...added])}
      />
      <AddLinkForm
        onAdd={async (url) => {
          onLinks((current) => (current.includes(url.trim()) ? current : [...current, url.trim()]))
          return true
        }}
      />
      {entries.length > 0 && (
        <ul className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li
              key={entry.key}
              className="flex items-center gap-2 rounded-md bg-pane px-2.5 py-1.5 text-ui text-ink-2"
            >
              {entry.icon}
              <span dir="auto" className="min-w-0 flex-1 truncate">
                {entry.text}
              </span>
              <IconButton
                label={t('topics.remove', { topic: entry.text })}
                size="sm"
                inkOnHover
                className="-my-1 -me-1.5"
                onClick={entry.remove}
              >
                <X className="size-3.5" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </FormField>
  )
}
