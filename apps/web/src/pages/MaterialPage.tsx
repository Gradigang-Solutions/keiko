import { useParams } from '@tanstack/react-router'
import { NotFound } from '@/components/page/NotFound'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { SidePanelToggle } from '@/components/sidePanel/SidePanelToggle'
import {
  BackToTopic,
  DocumentViewer,
  ImageMaterial,
  LinkMaterial,
  NoteMaterial,
  useMaterialItem,
  type ViewedDocument,
} from '@/features/material'
import { TopicTreePanel, useTopicTreePanel } from '@/features/topics'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'

/** A PDF in the viewer, anything else as a reading page. */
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
