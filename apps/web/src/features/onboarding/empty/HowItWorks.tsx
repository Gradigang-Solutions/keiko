import { useT } from '@/lib/i18n/useT'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'

/** The three steps of how Keiko works, under the ways to start. */
export function HowItWorks() {
  const t = useT()
  const steps: [string, string][] = [
    [t('home.how1'), t('home.how1Body')],
    [t('home.how2'), t('home.how2Body')],
    [t('home.how3'), t('home.how3Body')],
  ]
  return (
    <Panel as="section" pad="normal">
      <PanelTitle size="body" title={t('home.how')} />
      <ol className="grid gap-5 sm:grid-cols-3">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="font-mono text-ui text-brand-text">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-body font-semibold">{title}</span>
              <span className="text-ui text-ink-3">{body}</span>
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
