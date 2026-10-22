import { useParams } from '@tanstack/react-router'
import { NotFound } from '@/shared/ui/page/NotFound'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { SidePanelToggle } from '@/shared/ui/sidePanel/SidePanelToggle'
import { BackToTopic } from './components/reader/BackToTopic'
import { DocumentViewer } from './components/document/DocumentViewer'
import { ImageMaterial } from './components/reader/ImageMaterial'
import { LinkMaterial } from './components/reader/LinkMaterial'
import { NoteMaterial } from './components/reader/NoteMaterial'
import { useMaterialItem } from './hooks/useMaterialItem'
import { type ViewedDocument } from './lib/types'
import { TopicTreePanel, useTopicTreePanel } from '@/features/topics'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export function MaterialPage() {
  const { materialId } = useParams({ strict: false }) as { materialId: string }
  const item = useMaterialItem(materialId)
  if (item === undefined) return null
  if (item === null) return <NotFound title="screen.notFound" />
  if (item.document) return <TreeDocumentViewer key={item.document.id} document={item.document} />
  const { material } = item
  return (
    <Page width="reading" top="bar">
      <BackToTopic topicId={material.topicId} />
      <PageHeader title={material.title} titleDir="auto" />
      {material.kind === 'note' ? (
        <NoteMaterial material={material} />
      ) : material.kind === 'image' ? (
        <ImageMaterial material={material} />
      ) : (
        material.kind === 'link' && <LinkMaterial material={material} />
      )}
    </Page>
  )
}

function TreeDocumentViewer({ document }: { document: ViewedDocument }) {
  const t = useT()
  const phone = usePhone()
  const panel = useTopicTreePanel()
  return (
    <DocumentViewer
      document={document}
      tree={!phone && <TopicTreePanel currentId={document.topicId} panel={panel} />}
      treeToggle={!panel.open && <SidePanelToggle label={t('topic.showTree')} peek={panel.peek} />}
    />
  )
}
