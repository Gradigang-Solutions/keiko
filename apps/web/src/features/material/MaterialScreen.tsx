import { Button } from '@keiko/ui-web/components/button'
import { ExternalLink, Pencil, Sparkle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueryOrNull } from '@/lib/read'
import { usePhone } from '@/lib/phone'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { BackLink } from '@/components/page/BackLink'
import { NotFound } from '@/components/page/NotFound'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { PhoneBar } from '@/components/PhoneBar'
import { DocumentViewer } from './DocumentViewer'
import { useFileUrl } from '@/lib/media'

export function MaterialScreen({ materialId }: { materialId: string }) {
  const material = useQueryOrNull('topic.material.get', { materialId, text: false })
  if (material === undefined) return null
  if (material === null) return <NotFound title="screen.notFound" />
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
            className="flex items-center gap-2 text-lead text-brand-text hover:underline"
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
  const run = useRun()
  const phone = usePhone()
  const back = () => run('nav.topic.open', { topicId })
  return (
    <Page width="reading" top="bar">
      {phone ? (
        <PhoneBar back={{ label: t('screen.topic'), onBack: back }} />
      ) : (
        <BackLink label={t('screen.topic')} onBack={back} />
      )}
      <PageHeader title={title} titleDir="auto" />
      {children}
    </Page>
  )
}

function NoteView({ id, markdown, drafted }: { id: string; markdown: string; drafted: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<string | null>(null)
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

function ImageView({ blobId, title }: { blobId: string | null; title: string }) {
  const t = useT()
  const url = useFileUrl(blobId)
  if (url === undefined) return null
  if (url === null) return <EmptyNote align="start">{t('material.unavailable')}</EmptyNote>
  return <img src={url} alt={title} className="max-w-full rounded-lg border border-line" />
}
