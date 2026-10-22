import { Section } from '@/components/panel/Section'
import { useT } from '@/lib/i18n/useT'
import { AddLinkForm } from '../add/AddLinkForm'
import { UploadButton } from '../add/UploadButton'
import { useAddMaterial } from '../add/useAddMaterial'
import { DocumentCards } from './DocumentCards'
import { ImageFigure } from './ImageFigure'
import { LinkRows } from './LinkRows'
import { useMaterial } from './useMaterial'

/** The topic's material on phone: one section, links last, then a field to add one. */
export function PhoneTopicMaterials({ topicId }: { topicId: string }) {
  const t = useT()
  const items = useMaterial(topicId)
  const add = useAddMaterial()
  const links = items?.filter((m) => m.kind === 'link') ?? []
  return (
    <Section
      title={t('topic.material')}
      end={<UploadButton onFiles={(files) => void add.addFiles(topicId, files)} />}
    >
      {items && items.length > links.length && (
        <div className="flex flex-col gap-2">
          <DocumentCards items={items.filter((m) => m.kind === 'document' || m.kind === 'note')} />
          <div className="flex flex-wrap gap-2">
            {items
              .filter((m) => m.kind === 'image')
              .map((item) => (
                <ImageFigure key={item.id} item={item} />
              ))}
          </div>
        </div>
      )}
      {links.length > 0 && <LinkRows items={links} />}
      <AddLinkForm onAdd={(url) => add.addLink(topicId, url)} />
    </Section>
  )
}
