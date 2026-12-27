import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { DropZone } from '@/shared/ui/forms/DropZone'
import { Section } from '@/shared/ui/panel/Section'
import { useT } from '@/shared/hooks/i18n/useT'
import { AddLinkForm } from '@/features/material'
import { MATERIAL_TYPES } from '@/features/material'
import { UploadButton } from '../UploadButton'
import { useAddMaterial } from '@/features/material'
import { DocumentCards } from './DocumentCards'
import { ImageFigure } from './ImageFigure'
import { LinkRows } from './LinkRows'
import { useMaterial } from '@/features/material'

export function TopicMaterials({ topicId }: { topicId: string }) {
  const t = useT()
  const items = useMaterial(topicId)
  const add = useAddMaterial()
  const [adding, setAdding] = useState(false)
  if (!items) return null
  const documents = items.filter((item) => item.kind === 'document' || item.kind === 'note')
  const links = items.filter((item) => item.kind === 'link')
  const images = items.filter((item) => item.kind === 'image')
  const addFiles = (files: File[]) => void add.addFiles(topicId, files)
  return (
    <>
      <Section
        title={t('topic.documents')}
        count={documents.length}
        end={<UploadButton onFiles={addFiles} />}
      >
        <div className="flex flex-wrap gap-3">
          <DocumentCards items={documents} />
          <DropZone
            accept={MATERIAL_TYPES}
            className="min-w-[240px] flex-[1_1_240px] sm:max-w-xs"
            title={t('topic.dropFiles')}
            detail={t('topic.dropDetail')}
            onFiles={addFiles}
          />
        </div>
      </Section>
      <Section
        title={t('topic.links')}
        count={links.length}
        end={
          !adding &&
          links.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              {t('material.addLink')}
            </Button>
          )
        }
      >
        {(adding || links.length === 0) && (
          <AddLinkForm onAdd={(url) => add.addLink(topicId, url)} />
        )}
        {links.length > 0 && <LinkRows items={links} />}
      </Section>
      {images.length > 0 && (
        <Section title={t('topic.images')} count={images.length}>
          <div className="flex flex-wrap gap-3">
            {images.map((item) => (
              <ImageFigure key={item.id} item={item} />
            ))}
          </div>
        </Section>
      )}
    </>
  )
}
