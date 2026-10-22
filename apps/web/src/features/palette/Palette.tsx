import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { CornerDownLeft } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { KeyHint } from '@/components/launcher/KeyHint'
import { KeyHints } from '@/components/launcher/KeyHints'
import { LauncherDialog } from '@/components/launcher/LauncherDialog'
import { PaletteBar } from './PaletteBar'
import { PaletteBody } from './PaletteBody'
import { usePalette } from './state/usePalette'

/** The command palette: the bar, the list, and the key hints on wide screens. */
export function Palette() {
  const t = useT()
  const phone = usePhone()
  const palette = usePalette()
  const { options, typing, picking, rtl } = palette
  const inside = options || typing || picking
  return (
    <LauncherDialog
      open={palette.open}
      onClose={palette.close}
      phone={phone}
      title={t('palette.title')}
      description={t('palette.placeholder')}
      width="palette"
      peek={palette.peeking}
      onEscapeKeyDown={(event) => {
        if (inside) {
          event.preventDefault()
          palette.back()
        }
      }}
    >
      <PaletteBar palette={palette} />
      <PaletteBody palette={palette} />
      {!phone && (
        <KeyHints>
          <KeyHint
            keys={
              <>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
              </>
            }
          >
            {options ? t('palette.preview') : t('search.navigate')}
          </KeyHint>
          <KeyHint
            keys={
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
            }
          >
            {options || typing ? t('palette.apply') : t('palette.run')}
          </KeyHint>
          <KeyHint keys={<Kbd>{(inside ? !rtl : rtl) ? '←' : '→'}</Kbd>}>
            {inside ? t('palette.back') : t('palette.openOptions')}
          </KeyHint>
          {palette.previewing && (
            <KeyHint keys={<Shortcut keys="Shift" />}>{t('palette.peek')}</KeyHint>
          )}
          <KeyHint end>{t('palette.count', { count: palette.rows.length })}</KeyHint>
        </KeyHints>
      )}
    </LauncherDialog>
  )
}
