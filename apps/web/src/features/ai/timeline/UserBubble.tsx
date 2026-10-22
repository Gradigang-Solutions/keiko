import type { ChatEntry } from '@keiko/commands'
import { useT } from '@/lib/i18n/useT'
import { ContextChip } from '../context/ContextChip'
import { UserCharts } from './UserCharts'

type UserEntry = Extract<ChatEntry, { role: 'user' }>

/** Your message, with the items and files it carried. */
export function UserBubble({ entry }: { entry: UserEntry }) {
  const said = useSaid()
  const files = entry.parts.flatMap((part) =>
    part.type === 'file'
      ? [{ kind: 'file' as const, hash: part.hash, name: part.name, mediaType: part.mediaType }]
      : [],
  )
  const carried = [...files, ...(entry.context ?? [])]
  return (
    <div className="flex flex-col items-end gap-1.5">
      {carried.length > 0 && (
        <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
          {carried.map((item, i) => (
            <ContextChip key={i} item={item} />
          ))}
        </div>
      )}
      <UserCharts entry={entry} />
      <div
        dir="auto"
        className="max-w-[85%] rounded-xl bg-pane px-3.5 py-2.5 text-lead whitespace-pre-wrap text-ink-1"
      >
        {said(entry)}
      </div>
    </div>
  )
}

/** A screen's request shows as the user asked it, in their language, not as sent. */
function useSaid() {
  const t = useT()
  return ({ intent, parts }: UserEntry): string => {
    switch (intent?.kind) {
      case 'explain':
        return t('ask.intent.explain')
      case 'propose':
        return t('ask.proposeCard')
      case 'fix':
        return t('ask.intent.fix', { reason: t(`ask.fixReason.${intent.reason}`) })
      case 'explainSelection':
        return `${t('ask.intent.explainSelection')}\n“${intent.text}”`
      case 'buildDeck':
        return t('ask.intent.buildDeck', { name: intent.name })
      case 'draftMaterial':
        return t('ask.intent.draftMaterial', { topic: intent.topic })
      case 'draftFromHighlights':
        return t('ask.intent.draftFromHighlights', { count: intent.count })
      case 'analyzeSession':
        return t('ask.intent.analyzeSession')
      case 'analyzeWeakSpots':
        return intent.topic
          ? t('ask.intent.weakSpots', { topic: intent.topic })
          : t('ask.suggest.lapses')
      case 'explainStats':
        return t('ask.intent.explainStats', { range: t(`stats.range.${intent.range}`) })
      case 'cleanUpTags':
        return t('ask.suggest.tags')
      default:
        return parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
    }
  }
}
