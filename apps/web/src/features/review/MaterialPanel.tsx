import { cn } from 'cn'
import { AlignLeft, ArrowUpRight, FileText, Image, Link2, X } from 'lucide-react'
import { TopicDot } from '@/components/Topic'
import { useMaterial, type MaterialItem } from '@/features/topics'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

const icons = { document: FileText, note: AlignLeft, link: Link2, image: Image }

/**
 * Review's Material panel (02 §5.2): a section per topic of the card, its material to open (in
 * the viewer, or a link in a new tab). On wide screens it overlays the window's end, never
 * moving the card; on a phone, a sheet over the dimmed screen.
 */
export function MaterialPanel({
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
  const body = (
    <div className="flex flex-col gap-5 overflow-y-auto px-5 pt-5 pb-8">
      {card && topics && own.length === 0 && (
        <p className="text-[13.5px] text-ink-3">{t('review.material.noTopics')}</p>
      )}
      {own.map((topic) => (
        <TopicMaterial key={topic.id} topicId={topic.id} path={topic.path} />
      ))}
    </div>
  )
  const close = (
    <button
      type="button"
      aria-label={t('review.material.close')}
      onClick={onClose}
      className="absolute end-3 top-3 flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-pane"
    >
      <X className="size-4" />
    </button>
  )
  if (phone) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/30" onClick={onClose}>
        <section
          aria-label={t('review.material')}
          className="relative flex max-h-[75dvh] flex-col rounded-t-2xl bg-surface pt-3 pb-[env(safe-area-inset-bottom)]"
          onClick={(event) => event.stopPropagation()}
        >
          <span className="mx-auto h-1 w-9 rounded-full bg-line" />
          {close}
          {body}
        </section>
      </div>
    )
  }
  return (
    <section
      aria-label={t('review.material')}
      className="absolute end-0 top-14 bottom-0 z-20 flex w-[392px] max-w-full flex-col border-s border-line bg-surface shadow-[-12px_0_32px_rgba(20,20,30,0.06)]"
    >
      {close}
      {body}
    </section>
  )
}

function TopicMaterial({ topicId, path }: { topicId: string; path: string }) {
  const t = useT()
  const { bus } = useDevice()
  const items = useMaterial(topicId)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2 pe-8">
        <span className="flex min-w-0 items-center gap-1.5 rounded-md border border-line px-2 py-0.5">
          <TopicDot path={path} />
          <span dir="auto" className="truncate font-mono text-[12px]">
            {path}
          </span>
        </span>
        <button
          type="button"
          className="ms-auto inline-flex shrink-0 items-center gap-1 text-[12.5px] text-brand-text hover:underline"
          onClick={() => void bus.execute('nav.topic.open', { topicId }).catch(console.error)}
        >
          {t('review.material.topicPage')}
          <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
        </button>
      </div>
      {items && items.length === 0 && (
        <p className="text-[12.5px] text-ink-4">{t('review.material.none')}</p>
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
  const { bus } = useDevice()
  const Icon = icons[item.kind]
  const open = () => {
    if (item.kind === 'link' && item.url) window.open(item.url, '_blank', 'noopener')
    else void bus.execute('nav.material.open', { materialId: item.id }).catch(console.error)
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
        <Icon />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate text-[13.5px] text-ink-1">
            {item.title}
          </span>
          {item.kind === 'link' && item.url && (
            <span dir="ltr" className="truncate text-start text-[12px] text-ink-4">
              {new URL(item.url).host}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}
