import { cn } from '@keiko/ui-web/lib/utils'

const places = {
  inline: 'ms-auto px-1.5 leading-[18px]',
  rail: 'absolute -end-2 -top-1 min-w-4 px-1 text-center leading-4',
  tab: 'absolute -top-1 start-1/2 ms-2 px-1.5 leading-4',
}

/** `rail` and `tab` sit on the corner of their (relative) item's icon. */
export function CountBadge({ count, place }: { count: string; place: keyof typeof places }) {
  return (
    <span
      className={cn(
        'rounded-full bg-brand font-mono text-micro text-on-brand tabular-nums',
        places[place],
      )}
    >
      {count}
    </span>
  )
}
