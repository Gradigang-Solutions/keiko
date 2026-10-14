import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import { ArrowLeft, ExternalLink, Pencil } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/features/editor/MarkdownField'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { Placeholder } from '@/components/Placeholder'
import { useFileUrl } from './Material'
import { DocumentViewer } from './DocumentViewer'

/** A topic's material on its own screen: a document in the viewer, a note, an image, a link. */
export function MaterialScreen({ materialId }: { materialId: string }) {
  const material = useRead(
    async ({ synced }) => {
      const row = await synced.get('materials', materialId)
      return row && !row.deleted ? row : null
    },
    [materialId],
  )
  if (material === undefined) return null
  if (material === null) return <Placeholder title="screen.notFound" />
  if (material.kind === 'document' && material.blobId) {
    return (
      <DocumentViewer
        key={material.id}
        document={{
          id: material.id,
          topicId: material.topicId,
          title: material.title,
          blobId: material.blobId,
          lastPage: material.lastPage,
        }}
      />
    )
  }
  return (
    <Frame topicId={material.topicId} title={material.title}>
      {material.kind === 'note' ? (
        <NoteView id={material.id} markdown={material.markdown ?? ''} />
      ) : material.kind === 'image' ? (
        <ImageView blobId={material.blobId} title={material.title} />
      ) : (
        material.url && (
          <a
            href={material.url}
            target="_blank"
            rel="noreferrer noopener"
            className="flex items-center gap-2 text-[15px] text-brand-text hover:underline"
          >
            <ExternalLink className="size-4" />
            {material.url}
          </a>
        )
      )}
    </Frame>
  )
}

function Frame({
  topicId,
  title,
  children,
}: {
  topicId: string
  title: string
  children: ReactNode
}) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 pt-5 pb-24 sm:px-7 sm:pt-7">
      <button
        type="button"
        className="flex items-center gap-1 self-start text-[13.5px] text-brand-text"
        onClick={() => void bus.execute('nav.topic.open', { topicId }).catch(console.error)}
      >
        <ArrowLeft className="size-4 rtl:-scale-x-100" />
        {t('screen.topic')}
      </button>
      <h1 dir="auto" className="font-serif text-[32px] leading-tight">
        {title}
      </h1>
      {children}
    </div>
  )
}

/** A note: rendered, and edited in place (`topic.material.update`). */
function NoteView({ id, markdown }: { id: string; markdown: string }) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<string | null>(null)
  const html = useMemo(() => renderMarkdown(markdown), [markdown])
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
                .execute('topic.material.update', { materialId: id, markdown: draft })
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
      <Button variant="outline" size="sm" className="self-end" onClick={() => setDraft(markdown)}>
        <Pencil />
        {t('topic.edit')}
      </Button>
      <div
        dir="auto"
        className="card-face font-serif text-[17px] leading-[1.6]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}

function ImageView({ blobId, title }: { blobId: string | null; title: string }) {
  const t = useT()
  const url = useFileUrl(blobId)
  if (url === undefined) return null
  if (url === null) return <p className="text-[14px] text-ink-3">{t('material.unavailable')}</p>
  return <img src={url} alt={title} className="max-w-full rounded-lg border border-line" />
}
