import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { DropZone } from '@/components/forms/DropZone'
import { Section } from '@/components/panel/Section'
import { useT } from '@/lib/i18n/useT'
import { AddLinkForm } from '../add/AddLinkForm'
import { MATERIAL_TYPES } from '../add/materialFiles'
import { UploadButton } from '../add/UploadButton'
import { useAddMaterial } from '../add/useAddMaterial'
import { DocumentCards } from './DocumentCards'
import { ImageFigure } from './ImageFigure'
import { LinkRows } from './LinkRows'
import { useMaterial, type MaterialItem } from './useMaterial'

/** The topic page's documents, links and images, each in its section. */
export function TopicMaterials({ topicId }: { topicId: string }) {
  const t = useT()
  const items = useMaterial(topicId)
  const add = useAddMaterial()
  const [adding, setAdding] = useState(false)
  if (!items) return null
  const of = (...kinds: MaterialItem['kind'][]) => items.filter((m) => kinds.includes(m.kind))
  const documents = of('document', 'note')
  const links = of('link')
  const images = of('image')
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
