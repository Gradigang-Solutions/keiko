import { ChevronDown, ChevronRight } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { IconButton } from '@/shared/ui/buttons/IconButton'

export function FoldButton({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const t = useT()
  return (
    <IconButton
      label={t(collapsed ? 'decks.expand' : 'decks.collapse')}
      aria-expanded={!collapsed}
      size="sm"
      inkOnHover
      className="-mx-1.5"
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
    >
      {collapsed ? (
        <ChevronRight className="size-3.5 rtl:-scale-x-100" />
      ) : (
        <ChevronDown className="size-3.5" />
      )}
    </IconButton>
  )
}
