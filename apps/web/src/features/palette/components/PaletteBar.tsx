import { Kbd } from '@keiko/ui-web/components/kbd'
import { ChevronRight } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { LauncherBar } from '@/shared/ui/launcher/LauncherBar'
import { LauncherInput } from '@/shared/ui/launcher/LauncherInput'
import type { PaletteState } from '../hooks/state/usePalette'
import { PALETTE_LIST } from '../lib/groups'

export function PaletteBar({ palette }: { palette: PaletteState }) {
  const t = useT()
  const { options, typing, picking, recording, titleOf } = palette
  return (
    <LauncherBar>
      <span className="font-mono text-reading text-brand-text">{'>'}</span>
      {(options ?? typing ?? picking ?? recording) && (
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-md bg-pane px-2 py-1 text-ui text-ink-2"
          onClick={palette.back}
        >
          {picking
            ? titleOf(picking.item, picking.picker)
            : recording
              ? `${t('settings.shortcuts')} › ${titleOf(recording)}`
              : titleOf((options ?? typing)!)}
          <ChevronRight className="size-3.5 rtl:-scale-x-100" />
        </button>
      )}
      <LauncherInput
        ref={palette.input}
        options={PALETTE_LIST}
        active={!recording && palette.active < palette.count ? palette.active : null}
        value={palette.text}
        placeholder={
          typing
            ? t('palette.typeValue')
            : options || picking
              ? t('palette.filter')
              : t('palette.placeholder')
        }
        aria-label={t('palette.title')}
        onChange={(event) => palette.filterBy(event.target.value)}
        onKeyDown={palette.onInputKey}
      />
      <Kbd>Esc</Kbd>
    </LauncherBar>
  )
}
