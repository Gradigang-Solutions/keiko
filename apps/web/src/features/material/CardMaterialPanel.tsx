import { cn } from '@keiko/ui-web/lib/utils'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { OverlayPanel } from '@/components/sidePanel/OverlayPanel'
import { MaterialIcon } from '@/components/topics/MaterialIcon'
import { TopicChip } from '@/components/topics/TopicChip'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useRun } from '@/lib/device/errors'
import { useMaterial, type MaterialItem } from './list/useMaterial'

/** The review's material panel: each of the card's topics with its materials. */
export function CardMaterialPanel({
  cardId,
  phone,
  onClose,
}: {
  cardId: string
  phone: boolean
  onClose: () => void
}) {
  const t = useT()
  const card = useQuery('card.get', { cardId })
  const topics = useQuery('topic.paths.list', undefined)
  const own = (card?.tags ?? []).flatMap(
    (tag) => topics?.filter((topic) => topic.path === tag) ?? [],
  )
  return (
    <OverlayPanel
      label={t('review.material')}
      closeLabel={t('review.material.close')}
      phone={phone}
      onClose={onClose}
      className="top-14"
    >
      <div className="flex flex-col gap-5 overflow-y-auto px-5 pt-5 pb-8">
        {card && topics && own.length === 0 && (
          <EmptyNote align="start">{t('review.material.noTopics')}</EmptyNote>
        )}
        {own.map((topic) => (
          <TopicMaterial key={topic.id} topicId={topic.id} path={topic.path} />
        ))}
      </div>
    </OverlayPanel>
  )
}

function TopicMaterial({ topicId, path }: { topicId: string; path: string }) {
  const t = useT()
  const run = useRun()
  const items = useMaterial(topicId)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2 pe-8">
        <TopicChip path={path} />
        <TextLink
          icon="out"
          className="ms-auto shrink-0"
          onClick={() => run('nav.topic.open', { topicId })}
        >
          {t('review.material.topicPage')}
        </TextLink>
      </div>
      {items && items.length === 0 && (
        <p className="text-ui text-ink-4">{t('review.material.none')}</p>
      )}
      <ul className="flex flex-col">
        {(items ?? []).map((item) => (
          <MaterialRow key={item.id} item={item} />
        ))}
      </ul>
    </section>
  )
}

function MaterialRow({ item }: { item: MaterialItem }) {
  const run = useRun()
  const open = () => {
    if (item.kind === 'link' && item.url) window.open(item.url, '_blank', 'noopener')
    else run('nav.material.open', { materialId: item.id })
  }
  return (
    <li>
      <button
        type="button"
        onClick={open}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-pane',
          '[&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-3',
        )}
      >
        <MaterialIcon kind={item.kind} />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate text-body text-ink-1">
            {item.title}
          </span>
          {item.kind === 'link' && item.url && (
            <span dir="ltr" className="truncate text-start text-meta text-ink-4">
              {new URL(item.url).host}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}
