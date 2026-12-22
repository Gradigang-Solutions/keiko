import { useState } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { splashDelay } from '@/shared/lib/screen/splash'

export function Splash({
  line,
  progress = null,
  note,
}: {
  line: string
  progress?: { done: number; total: number | null } | null
  note?: string
}) {
  const format = useFormat()
  const [delay] = useState(splashDelay)
  const share = progress?.total ? Math.min(1, progress.done / progress.total) : null
  return (
    <div className="keiko-splash" role="status">
      <div className="keiko-splash-logo" style={{ animationDelay: delay }}>
        <i />
        <i />
        <i />
      </div>
      <p className="keiko-splash-text tabular-nums">
        {line}
        {share !== null && <span aria-hidden> · {format.percent(share)}</span>}
      </p>
      {progress && (
        <div className="absolute inset-x-0 top-[calc(50%+56px)] flex flex-col items-center gap-3 px-6 text-center text-meta sm:top-[calc(50%+76px)] sm:text-ui">
          <div
            role="progressbar"
            aria-label={line}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share === null ? undefined : Math.round(share * 100)}
            className="h-1 w-64 sm:w-72 overflow-hidden rounded-full bg-line-soft"
          >
            <div
              className="h-full bg-brand transition-[width]"
              style={{ width: `${(share ?? 0) * 100}%` }}
            />
          </div>
          {note}
        </div>
      )}
    </div>
  )
}
