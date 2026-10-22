import { BarChart3, FileText, Flag, Hash, Tag } from 'lucide-react'
import type { ReactNode } from 'react'
import { CalloutButton } from '@/components/buttons/CalloutButton'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePages } from '@/lib/read/usePages'
import { AiMark } from '../AiMark'
import type { Analysis } from './useConversation'

/** The empty chat: an intro and suggestions, or a task chat's own welcome. */
export function Welcome({
  task,
  onDeck,
  onAnalysis,
}: {
  task: string | undefined
  onDeck: (text: string) => void
  onAnalysis: (analysis: Analysis) => void
}) {
  const t = useT()
  const format = useFormat()
  const latest = usePages('review.session.list', {}, (page) => page.sessions, { pageSize: 1 })
    ?.rows[0]
  if (task === 'deck' || task === 'edit')
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <AiMark size="lg" />
        <h1 className="font-serif text-figure leading-tight font-medium">
          {t(task === 'deck' ? 'ask.deckWelcome' : 'ask.editWelcome')}
        </h1>
        <p className="max-w-[460px] text-lead text-ink-3">
          {t(task === 'deck' ? 'ask.deckWelcomeBody' : 'ask.editWelcomeBody')}
        </p>
      </div>
    )
  return (
    <div className="flex flex-col items-center gap-6 py-10 text-center">
      <AiMark size="lg" />
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-page-title leading-tight font-medium tracking-heading">
          {t('ask.welcomeTitle')}
        </h1>
        <p className="text-lead text-ink-3">{t('ask.welcomeBody')}</p>
      </div>
      <div className="grid w-full gap-2.5 text-start sm:grid-cols-2">
        {latest && (
          <div className="sm:col-span-2">
            <CalloutButton
              icon={<BarChart3 />}
              title={t('ask.suggest.session')}
              hint={t('ask.sessionSummary', {
                when: format.date(latest.startedAt, { dateStyle: 'medium', timeStyle: 'short' }),
                cards: latest.answers,
                minutes: Math.max(1, Math.round(latest.durationMs / 60_000)),
                lapses: latest.lapses,
              })}
              onClick={() => onAnalysis({ kind: 'session', session: latest })}
            />
          </div>
        )}
        <Suggestion
          icon={<FileText />}
          title={t('ask.suggest.deck')}
          body={t('ask.suggest.deckBody')}
          onPick={() => onDeck(t('ask.prompt.deck'))}
        />
        <Suggestion
          icon={<Hash />}
          title={t('ask.suggest.course')}
          body={t('ask.suggest.courseBody')}
          onPick={() => onDeck(t('ask.prompt.course'))}
        />
        <Suggestion
          icon={<Flag />}
          title={t('ask.suggest.lapses')}
          body={t('ask.suggest.lapsesBody')}
          onPick={() => onAnalysis({ kind: 'lapses' })}
        />
        <Suggestion
          icon={<Tag />}
          title={t('ask.suggest.tags')}
          body={t('ask.suggest.tagsBody')}
          onPick={() => onAnalysis({ kind: 'tags' })}
        />
      </div>
    </div>
  )
}

function Suggestion({
  icon,
  title,
  body,
  onPick,
}: {
  icon: ReactNode
  title: string
  body: string
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3.5 text-start hover:border-ink-4/40 [&_svg]:size-4 [&_svg]:text-brand-text"
      onClick={onPick}
    >
      <span className="flex items-center gap-2 text-body font-semibold text-ink-1">
        {icon}
        {title}
      </span>
      <span className="text-ui text-ink-3">{body}</span>
    </button>
  )
}
