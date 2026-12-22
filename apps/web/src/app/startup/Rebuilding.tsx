import type { RebuildProgress } from '@keiko/core'
import { useEffect } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { rememberSplash } from '@/shared/lib/screen/splash'
import { Splash } from './Splash'

export function Rebuilding({ progress }: { progress: RebuildProgress | null }) {
  const t = useT()
  const opening = t('startup.opening')
  useEffect(() => rememberSplash({ text: opening }), [opening])
  return <Splash line={progress ? t('startup.rebuilding') : opening} progress={progress} />
}
