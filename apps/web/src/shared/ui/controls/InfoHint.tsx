import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { Info } from 'lucide-react'
import { usePhone } from '@/shared/hooks/usePhone'

/** A popover on a phone: a tooltip never opens on touch. */
export function InfoHint({ label, text }: { label: string; text: string }) {
  const phone = usePhone()
  const mark = (
    <button
      type="button"
      aria-label={label}
      className="rounded-full text-ink-4 hover:text-ink-2 focus-visible:text-ink-2"
    >
      <Info className="size-3.5" />
    </button>
  )
  if (phone) {
    return (
      <Popover>
        <PopoverTrigger asChild>{mark}</PopoverTrigger>
        <PopoverContent className="w-72 text-ui leading-relaxed text-ink-2">{text}</PopoverContent>
      </Popover>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{mark}</TooltipTrigger>
      <TooltipContent className="max-w-72 text-ui leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  )
}
