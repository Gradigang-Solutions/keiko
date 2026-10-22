import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { CommandLog } from './CommandLog'
import { CommandLogToggle } from './CommandLogToggle'
import { DeckProposal } from './deck/DeckProposal'
import { ItemList } from './items/ItemList'
import { ProposalActions } from './ProposalActions'
import { ProposalPill } from './ProposalPill'
import { useProposal, useProposalCount } from './useProposal'

/** A proposal's changes in full, in a dialog, to keep or leave out each one and apply. */
export function ProposalReview({
  proposalId,
  chatTitle,
  open,
  onOpenChange,
}: {
  proposalId: string
  chatTitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const run = useRun()
  const count = useProposalCount()
  const data = useProposal(open ? proposalId : null)
  const [log, setLog] = useState(false)
  const browse = (query: string) => {
    onOpenChange(false)
    run('nav.browse.open', { query })
  }
  const list = 'flex-1 gap-2.5 overflow-y-auto px-5 py-3'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(860px,90dvh)] flex-col gap-0 p-0 sm:max-w-reading">
        <div className="flex items-center gap-2.5 border-b border-line-soft py-4 ps-5 pe-12">
          <DialogTitle className="shrink-0 text-lead font-semibold">
            {t(data?.impact.deck ? 'ask.deck.title' : 'ask.proposed')}
          </DialogTitle>
          {data && (
            <span className="min-w-0 truncate text-ui text-ink-4">
              {count(data.proposal, data.impact)}
            </span>
          )}
          <span className="flex-1" />
          {data && <ProposalPill proposal={data.proposal} />}
        </div>
        <DialogDescription className={cn('px-5 pt-3 text-ui text-ink-4', !chatTitle && 'sr-only')}>
          {chatTitle ? t('ask.fromChat', { title: chatTitle }) : t('ask.proposed')}
        </DialogDescription>
        {!data ? (
          <ol className={cn('flex flex-col', list)} />
        ) : log ? (
          <div className="flex-1 overflow-y-auto px-5 py-3">
            <CommandLog proposal={data.proposal} />
          </div>
        ) : data.impact.deck ? (
          <div className="flex-1 overflow-y-auto px-5 py-3">
            <DeckProposal proposal={data.proposal} impact={data.impact} onBrowse={browse} />
          </div>
        ) : (
          <ItemList
            proposal={data.proposal}
            impact={data.impact}
            onBrowse={browse}
            className={list}
          />
        )}
        {data && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
            <CommandLogToggle on={log} onChange={setLog} />
            <span className="flex-1" />
            <ProposalActions proposal={data.proposal} impact={data.impact} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
