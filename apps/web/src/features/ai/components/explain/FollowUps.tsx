import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function FollowUps({ chatId, onAsk }: { chatId: string; onAsk: (text: string) => void }) {
  const t = useT()
  const run = useRun()
  return (
    <div className="flex flex-wrap gap-1.5">
      <Chip onClick={() => onAsk(t('ask.simplerPrompt'))}>{t('ask.simpler')}</Chip>
      <Chip onClick={() => onAsk(t('ask.analogyPrompt'))}>{t('ask.analogy')}</Chip>
      <Chip onClick={() => run('ai.card.propose', { chatId })}>
        <Plus className="size-3.5" />
        {t('ask.proposeCard')}
      </Chip>
    </div>
  )
}

function Chip({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="flex h-7 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-ui text-ink-2 hover:border-ink-4/40"
      onClick={onClick}
    >
      {children}
    </button>
  )
}
