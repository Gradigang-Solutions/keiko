import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowLeft } from 'lucide-react'

const tones = {
  quiet: 'text-ui text-ink-3 hover:text-ink-1 [&_svg]:size-3.5',
  brand: 'text-body text-brand-text [&_svg]:size-4',
}

export function BackLink({
  label,
  onBack,
  tone = 'brand',
  className,
}: {
  label: string
  onBack: () => void
  tone?: keyof typeof tones
  className?: string
}) {
  return (
    <button
      type="button"
      className={cn('flex min-w-0 items-center gap-1 self-start', tones[tone], className)}
      onClick={onBack}
    >
      <ArrowLeft className="shrink-0 rtl:-scale-x-100" />
      <span dir="auto" className="truncate">
        {label}
      </span>
    </button>
  )
}
