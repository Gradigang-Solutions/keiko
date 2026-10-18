import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import { ArrowLeft, ExternalLink, Pencil, Sparkle } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueryOrNull } from '@/lib/read'
import { usePhone } from '@/lib/phone'
import { Placeholder } from '@/components/Placeholder'
import { PhoneBar } from '@/components/PhoneBar'
import { DocumentViewer } from './DocumentViewer'
import { useFileUrl } from '@/lib/media'

/** A topic's material on its own screen: a document in the viewer, a note, an image, a link. */
export function MaterialScreen({ materialId }: { materialId: string }) {
  const material = useQueryOrNull('topic.material.get', { materialId, text: false })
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
        }}
      />
    )
  }
  return (
    <Frame topicId={material.topicId} title={material.title}>
      {material.kind === 'note' ? (
        <NoteView id={material.id} markdown={material.markdown ?? ''} drafted={material.drafted} />
      ) : material.kind === 'image' ? (
        <ImageView blobId={material.blobId} title={material.title} />
      ) : (
        material.kind === 'link' &&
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
  const phone = usePhone()
  const back = () => void bus.execute('nav.topic.open', { topicId }).catch(console.error)
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 pt-1 pb-4 sm:px-7 sm:pt-7 sm:pb-7">
      {phone ? (
        <PhoneBar back={{ label: t('screen.topic'), onBack: back }} />
      ) : (
        <button
          type="button"
          className="flex items-center gap-1 self-start text-[13.5px] text-brand-text"
          onClick={back}
        >
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
          {t('screen.topic')}
        </button>
      )}
      <h1 dir="auto" className="font-serif text-[32px] leading-tight">
        {title}
      </h1>
      {children}
    </div>
  )
}

/**
 * A note: rendered, and edited in place (`topic.material.update`); one the AI wrote says so until
 * it's edited.
 */
function NoteView({ id, markdown, drafted }: { id: string; markdown: string; drafted: boolean }) {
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
      <div className="flex items-center gap-3">
        {drafted && (
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-4">
            <Sparkle className="size-3 text-brand-text" />
            {t('material.drafted')}
          </span>
        )}
        <Button variant="outline" size="sm" className="ms-auto" onClick={() => setDraft(markdown)}>
          <Pencil />
          {t('topic.edit')}
        </Button>
      </div>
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
