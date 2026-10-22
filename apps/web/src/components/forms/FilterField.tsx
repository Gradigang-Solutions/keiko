import type { ComponentProps, ReactNode, Ref } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@keiko/ui-web/lib/utils'

const frames = {
  boxed: 'rounded-lg border border-line bg-surface px-3 focus-within:border-brand/60',
  soft: 'rounded-lg bg-pane px-3',
  bar: 'border-b border-line-soft px-4',
}

const sizes = {
  sm: { box: 'h-8 text-ui', icon: 'size-3.5' },
  md: { box: 'h-10 text-ui', icon: 'size-4' },
  lg: { box: 'h-11 text-body', icon: 'size-4' },
}

export function FilterField({
  value,
  onChange,
  label,
  placeholder,
  inputRef,
  frame = 'boxed',
  size = 'md',
  mono = false,
  end,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'size' | 'ref' | 'className'> & {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
  inputRef?: Ref<HTMLInputElement>
  frame?: keyof typeof frames
  size?: keyof typeof sizes
  mono?: boolean
  end?: ReactNode
  className?: string
}) {
  return (
    <label
      className={cn('flex shrink-0 items-center gap-2', frames[frame], sizes[size].box, className)}
    >
      <Search className={cn('shrink-0 text-ink-4', sizes[size].icon)} />
      <input
        ref={inputRef}
        dir="auto"
        value={value}
        aria-label={label}
        placeholder={placeholder}
        className={cn(
          'min-w-0 flex-1 bg-transparent text-ink-1 outline-none placeholder:text-ink-4',
          mono && 'font-mono placeholder:font-sans',
        )}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {end}
    </label>
  )
}
