import { Button } from '@keiko/ui-web/components/button'
import { Pencil, Sparkle } from 'lucide-react'
import { useState } from 'react'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import type { MaterialOf } from '../useMaterialItem'

export function NoteMaterial({ material }: { material: MaterialOf<'note'> }) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<string | null>(null)
  const markdown = material.markdown
  if (draft !== null) {
    return (
      <div className="flex flex-col gap-3">
        <MarkdownField label={t('material.note')} value={draft} onChange={setDraft} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDraft(null)}>
            {t('dialog.cancel')}
          </Button>
          <Button
            onClick={() =>
              void bus
                .execute('topic.material.update', { materialId: material.id, markdown: draft })
                .then(() => setDraft(null))
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('editor.save')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        {material.drafted && (
          <span className="flex items-center gap-1.5 text-ui text-ink-4">
            <Sparkle className="size-3 text-brand-text" />
            {t('material.drafted')}
          </span>
        )}
        <Button variant="outline" size="sm" className="ms-auto" onClick={() => setDraft(markdown)}>
          <Pencil />
          {t('topic.edit')}
        </Button>
      </div>
      <MarkdownView source={markdown} />
    </div>
  )
}
