import { cn } from '@keiko/ui-web/lib/utils'
import { Hash } from 'lucide-react'
import { masteryTone } from '@/components/topics/masteryTone'
import { MaterialIcon } from '@/components/topics/MaterialIcon'
import { metaLine } from '@/lib/i18n/metaLine'
import { Highlight } from './Highlight'
import type { Found, Row, RowContext } from './row'

/** The topics and materials found, with the matched words marked. */
export function libraryRows({ results, needle }: Found, { t, format, go }: RowContext): Row[] {
  const rows: Row[] = []
  for (const topic of results.topics) {
    const tone = masteryTone(topic.mastery)
    rows.push({
      key: `t${topic.id}`,
      group: 'topics',
      icon: <Hash />,
      mono: true,
      title: <Highlight text={topic.path} needle={needle} />,
      detail: metaLine([
        topic.title,
        t('home.cards', { count: topic.cards }),
        topic.documents ? t('search.documents', { count: topic.documents }) : null,
        topic.materialNotes ? t('topics.notes', { count: topic.materialNotes }) : null,
      ]),
      end:
        topic.cards > 0 ? (
          <span className={cn('font-mono text-meta', tone.text)}>
            {format.percent(topic.mastery / 100)}
          </span>
        ) : undefined,
      open: () => go('nav.topic.open', { topicId: topic.id }),
    })
  }
  for (const item of results.material) {
    rows.push({
      key: `m${item.id}`,
      group: 'material',
      icon: <MaterialIcon kind={item.kind} />,
      title: <Highlight text={item.title} needle={needle} />,
      detail: (
        <>
          <span className="font-mono">{item.topicPath}</span>
          {item.excerpt && (
            <>
              {' · '}
              <Highlight text={item.excerpt} needle={needle} />
            </>
          )}
        </>
      ),
      open: () => go('nav.material.open', { materialId: item.id }),
    })
  }
  return rows
}
