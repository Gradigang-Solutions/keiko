import type { ReactNode } from 'react'

const titles = {
  compact: 'font-serif text-figure leading-tight font-normal tracking-heading',
  page: 'font-serif text-page-title leading-tight font-normal tracking-heading',
  display: 'font-serif text-display leading-[1.05] font-normal tracking-display',
}

export function PageHeader({
  title,
  size = 'page',
  overline,
  lead,
  aside,
  actions,
  titleDir,
}: {
  title?: ReactNode
  size?: keyof typeof titles
  overline?: ReactNode
  lead?: ReactNode
  aside?: ReactNode
  actions?: ReactNode
  titleDir?: 'auto'
}) {
  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {overline && (
          <div className="font-mono text-ui tracking-column text-ink-4 uppercase">{overline}</div>
        )}
        {title && (
          <h1 dir={titleDir} className={titles[size]}>
            {title}
          </h1>
        )}
        {lead && <p className="text-lead text-ink-3">{lead}</p>}
      </div>
      {aside && <div className="flex gap-6">{aside}</div>}
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
    </header>
  )
}
