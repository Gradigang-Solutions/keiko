import type { ReactNode } from 'react'
import { InfoHint } from '@/components/controls/InfoHint'

const sizes = { lead: 'text-lead', body: 'text-body', ui: 'text-ui' }

/** The title line inside a padded panel. */
export function PanelTitle({
  title,
  detail,
  count,
  hint,
  end,
  size = 'lead',
}: {
  title: string
  detail?: ReactNode
  count?: ReactNode
  hint?: string
  end?: ReactNode
  size?: keyof typeof sizes
}) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 className={`${sizes[size]} font-semibold`}>{title}</h2>
      {count !== undefined && <span className="text-meta text-ink-4">{count}</span>}
      {hint && (
        <span className="self-center">
          <InfoHint label={title} text={hint} />
        </span>
      )}
      {detail && <span className="ms-auto text-meta text-ink-4">{detail}</span>}
      {end && <div className="ms-auto self-center">{end}</div>}
    </div>
  )
}
