import type { CommandId } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowLeft, BookOpen, Sparkle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { CommandKeys } from '@/components/controls/CommandKeys'
import { IconButton } from '@/components/buttons/IconButton'
import { Pill } from '@/components/controls/Pill'
import type { PanelKind } from './useReviewPanel'

/** The bar on top of the review and its end screens; the panel toggles show while studying. */
export function SessionBar({
  exitLabel,
  onExit,
  center,
  preview = false,
  panels,
  children,
}: {
  exitLabel: string
  onExit: () => void
  center: ReactNode
  preview?: boolean
  panels?: { open: PanelKind | null; ai: boolean; onToggle: (kind: PanelKind) => void }
  children?: ReactNode
}) {
  const t = useT()
  const phone = usePhone()
  const end = preview || panels || children
  return (
    <header className="relative flex h-14 shrink-0 items-center gap-4 border-b border-line-soft bg-paper px-5">
      {phone ? (
        <IconButton
          label={exitLabel}
          size="lg"
          shape="round"
          tone="normal"
          className="-ms-2"
          onClick={onExit}
        >
          <X className="size-5" />
        </IconButton>
      ) : (
        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-8 items-center gap-1.5 rounded-md ps-2 pe-2.5 text-ui font-medium text-ink-2 hover:bg-pane"
        >
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
          {exitLabel}
          <CommandKeys id="review.end" />
        </button>
      )}
      <div className="absolute start-1/2 flex -translate-x-1/2 items-center gap-3.5 rtl:translate-x-1/2">
        {center}
      </div>
      {end && (
        <div className="ms-auto flex items-center gap-1.5">
          {preview && (
            <Pill tone="brand" radius="md">
              {t('review.preview')}
            </Pill>
          )}
          {panels && (
            <>
              <PanelToggle
                pressed={panels.open === 'material'}
                icon={<BookOpen />}
                label={t('review.material')}
                command="ui.review.panel.set"
                onClick={() => panels.onToggle('material')}
              />
              {panels.ai && (
                <PanelToggle
                  pressed={panels.open === 'explain'}
                  icon={<Sparkle />}
                  label={t('review.explain')}
                  command="ai.card.explain"
                  onClick={() => panels.onToggle('explain')}
                />
              )}
            </>
          )}
          {children}
        </div>
      )}
    </header>
  )
}

function PanelToggle({
  pressed,
  icon,
  label,
  command,
  onClick,
}: {
  pressed: boolean
  icon: ReactNode
  label: string
  command: CommandId
  onClick: () => void
}) {
  const phone = usePhone()
  if (phone) {
    return (
      <IconButton label={label} tone="normal" pressed={pressed} onClick={onClick}>
        {icon}
      </IconButton>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-ui font-medium text-ink-2 hover:bg-pane [&>svg]:size-4',
        pressed && 'bg-brand-soft text-brand-text hover:bg-brand-soft',
      )}
    >
      {icon}
      {label}
      <CommandKeys id={command} />
    </button>
  )
}
