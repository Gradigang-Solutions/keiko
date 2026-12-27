import { cssVariables, themes } from '@keiko/tokens'
import { useMemo } from 'react'
import { CardPaper, CardSides, renderFaces } from '@/features/cards'
import { useT } from '@/shared/hooks/i18n/useT'
import { ThemeContext } from '@/theme/theme'
import type { ShownCard } from '../lib/previewLink'
import { useCardPreview } from '../hooks/useCardPreview'

export function ShownCards() {
  const t = useT()
  const { state, cut } = useCardPreview()
  if (state.step === 'loading') return null
  if (state.step !== 'cards')
    return <p className="text-lead text-ink-2">{t(`preview.${state.step}`)}</p>
  return state.cards.map((card, i) => (
    // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- the cards are read once
    <CardBlock key={`${i}/${card.card}`} shown={card} scope={`preview-${i}`} cut={cut} />
  ))
}

const SCREENS = [
  { mode: 'light', theme: themes.keikoLight },
  { mode: 'dark', theme: themes.keikoDark },
] as const

function facesOf(
  face: ShownCard['face'],
  scope: string,
  files: ShownCard['files'],
  playLabel: string,
) {
  try {
    return renderFaces(face, scope, (name) => files[name] ?? null, playLabel)
  } catch {
    return null
  }
}

function CardBlock({
  shown,
  scope,
  cut,
}: {
  shown: ShownCard
  scope: string
  cut: ReadonlyMap<string, string[]>
}) {
  const t = useT()
  const playLabel = t('card.playSound')
  const { card, face, files } = shown
  const faces = useMemo(
    () => facesOf(face, scope, files, playLabel),
    [face, files, scope, playLabel],
  )
  return (
    <section className="flex flex-col gap-3">
      <h2 dir="auto" className="text-ui text-ink-3">
        {face.noteType.name} · {card}
      </h2>
      {!faces && <p className="text-lead text-ink-2">{t('preview.failed')}</p>}
      <div className="flex flex-wrap items-stretch gap-4">
        {faces &&
          SCREENS.map(({ mode, theme }) => (
            <ThemeContext.Provider key={mode} value={mode}>
              {[false, true].map((revealed) => {
                const screen = `${scope}/${mode}/${revealed ? 'back' : 'front'}`
                const lost = cut.get(screen) ?? []
                return (
                  <div key={String(revealed)} className="flex w-[390px] max-w-full flex-col gap-1">
                    {lost.length > 0 && (
                      <p className="text-ui text-red">
                        {t('preview.cutOff', { what: lost.join(', ') })}
                      </p>
                    )}
                    <div
                      data-screen={screen}
                      data-theme={mode}
                      style={{ ...cssVariables(theme), colorScheme: mode }}
                      className="flex flex-1 contain-paint flex-col rounded-2xl bg-paper p-3 text-ink-1 *:flex-1"
                    >
                      <CardPaper phone>
                        <CardSides
                          faces={faces}
                          revealed={revealed}
                          phone
                          scope={scope}
                          platform="mobile"
                        />
                      </CardPaper>
                    </div>
                  </div>
                )
              })}
            </ThemeContext.Provider>
          ))}
      </div>
    </section>
  )
}
