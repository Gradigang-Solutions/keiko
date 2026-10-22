import { cn } from '@keiko/ui-web/lib/utils'

const sizes = {
  sm: 'size-[26px] rounded-nav text-base',
  md: 'size-8 rounded-md text-lg',
  lg: 'size-11 rounded-lg text-2xl',
}

export function LogoMark({
  size = 'md',
  className,
}: {
  size?: keyof typeof sizes
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center bg-brand font-logo leading-none font-semibold text-on-brand',
        sizes[size],
        className,
      )}
    >
      稽
    </span>
  )
}
