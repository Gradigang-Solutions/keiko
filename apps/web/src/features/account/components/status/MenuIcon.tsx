import type { LucideIcon } from 'lucide-react'

export function MenuIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="flex w-[26px] shrink-0 justify-center">
      <Icon />
    </span>
  )
}
