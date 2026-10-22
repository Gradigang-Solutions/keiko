import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'

const tones = {
  brand: 'text-brand-text',
  muted: 'text-ink-3 hover:text-ink-1',
  danger: 'text-red',
}
const sizes = { meta: 'text-meta', ui: 'text-ui' }

/** A text button that looks like a link; with `href` it opens that address in a new tab. */
export function TextLink({
  tone = 'brand',
  size = 'ui',
  icon,
  className,
  children,
  ...target
}: {
  tone?: keyof typeof tones
  size?: keyof typeof sizes
  icon?: 'out'
  className?: string
  children: ReactNode
} & ({ onClick: () => void } | { href: string })) {
  const classes = cn(
    'inline-flex items-center gap-1 text-start underline-offset-4 hover:underline [&_svg]:size-3.5 [&_svg]:shrink-0',
    tones[tone],
    sizes[size],
    className,
  )
  const content = (
    <>
      {children}
      {icon === 'out' && <ArrowUpRight className="rtl:-scale-x-100" />}
    </>
  )
  return 'href' in target ? (
    <a href={target.href} target="_blank" rel="noreferrer noopener" className={classes}>
      {content}
    </a>
  ) : (
    <button type="button" className={classes} onClick={target.onClick}>
      {content}
    </button>
  )
}
