import { FileArchive, Plus, Sparkle, Upload, type LucideIcon } from 'lucide-react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useT } from '@/shared/hooks/i18n/useT'
import { reportFailure, useRun } from '@/shared/lib/device/errors'
import { useAiEnabled } from '@/shared/hooks/ai/useAiEnabled'
import { useOpenLibraryFile } from '@/features/onboarding'

interface StartWay {
  key: string
  icon: LucideIcon
  title: string
  body: string
  run: () => void
  main?: boolean
}

export function useStartWays() {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const library = useOpenLibraryFile()
  const ai = useAiEnabled()
  const draftDeck = () => {
    const chatId = crypto.randomUUID()
    void bus
      .execute('ai.deck.draft', { chatId })
      .then(() => bus.execute('nav.ai.open', { chatId }))
      .catch((error: unknown) => reportFailure(t, error))
  }
  const ways: StartWay[] = [
    {
      key: 'import',
      icon: Upload,
      title: t('onboarding.import'),
      body: t('home.emptyImportBody'),
      run: () => run('ui.import.open'),
      main: true,
    },
    {
      key: 'deck',
      icon: Plus,
      title: t('home.emptyDeck'),
      body: t('home.emptyDeckBody'),
      run: () => run('ui.newDeck.open'),
    },
    ...(ai
      ? [
          {
            key: 'ai',
            icon: Sparkle,
            title: t('home.emptyAi'),
            body: t('home.emptyAiBody'),
            run: draftDeck,
          },
        ]
      : []),
    {
      key: 'library',
      icon: FileArchive,
      title: t('onboarding.library'),
      body: t('onboarding.libraryBody'),
      run: library.choose,
    },
  ]
  return { ways, opener: library.opener }
}
