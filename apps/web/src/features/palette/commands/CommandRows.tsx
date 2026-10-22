import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { LauncherHeading } from '@/components/launcher/LauncherHeading'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { PaletteRow } from '../PaletteRow'
import type { PaletteState } from '../state/usePalette'
import { settingKey } from '../values/values'
import { groupTitles } from './groups'

/** The commands, under their group headings before typing, with the matched letters marked. */
export function CommandRows({ palette }: { palette: PaletteState }) {
  const t = useT()
  const phone = usePhone()
  const { text, active, setActive, rows, titleOf, locationOf, valueLabel, choose } = palette
  return rows.map((row, i) => {
    const heading = !text.trim() && (i === 0 || rows[i - 1]!.group !== row.group)
    const key = settingKey(row.item)
    return (
      <div key={`${row.group}:${row.item.id}:${row.picker?.kind ?? ''}:${row.shortcut ? 's' : ''}`}>
        {heading && <LauncherHeading>{t(groupTitles[row.group])}</LauncherHeading>}
        <PaletteRow
          active={i === active}
          onHover={() => setActive(i)}
          onClick={() => choose(row)}
          title={<Letters text={titleOf(row.item, row.picker)} at={row.at} />}
          detail={row.shortcut ? t('settings.shortcuts') : locationOf(row.item)}
          end={
            <>
              {i === active && !phone && (
                <span className="font-mono text-caption text-ink-4">{row.item.id}</span>
              )}
              {key && (
                <span className="text-ui text-ink-3">{valueLabel(row.item, row.item.value)}</span>
              )}
              {row.item.keys && !row.picker && <Shortcut keys={row.item.keys} />}
              {(row.picker || row.shortcut || key) && <ChevronForward />}
            </>
          }
        />
      </div>
    )
  })
}

function Letters({ text, at }: { text: string; at: readonly number[] }) {
  if (at.length === 0) return <>{text}</>
  const marks = new Set(at)
  return (
    <>
      {[...text].map((char, i) =>
        marks.has(i) ? (
          <span key={i} className="font-semibold text-brand-text">
            {char}
          </span>
        ) : (
          char
        ),
      )}
    </>
  )
}
