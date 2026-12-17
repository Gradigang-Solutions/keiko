import { Plus } from 'lucide-react'
import { IconButton } from './IconButton'

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton label={label} size="lg" shape="round" tone="brand" onClick={onClick}>
      <Plus className="size-5.5" />
    </IconButton>
  )
}
