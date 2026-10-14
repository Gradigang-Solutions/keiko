import type { RebuildProgress } from '@keiko/core'
import { useT } from '@/lib/language'

/** While an app update rebuilds the library's tables, before anything else can run. */
export function Rebuilding({ progress }: { progress: RebuildProgress | null }) {
  const t = useT()
  const share = progress && progress.total > 0 ? progress.done / progress.total : 0
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-paper">
      <p className="font-serif text-2xl">
        {t(progress ? 'startup.rebuilding' : 'startup.opening')}
      </p>
      {progress && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          className="h-1 w-64 overflow-hidden rounded-full bg-line-soft"
        >
          <div
            className="h-full bg-brand transition-[width]"
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </div>
  )
}
