import { ConnectPage } from '@/pages/connect/ConnectPage'
import { DeviceContext } from '@/shared/lib/device/DeviceContext'
import { LanguageFromSettings, LanguageProvider } from '@/shared/ui/LanguageProvider'
import { Running } from './running/Running'
import { connecting } from './startup/boot'
import { Elsewhere } from './startup/Elsewhere'
import { Failure } from './startup/Failure'
import { Rebuilding } from './startup/Rebuilding'
import { OpenElsewhere } from './startup/tabLock'
import { useStartedDevice } from './startup/useStartedDevice'

export function App() {
  const { device, progress, failure } = useStartedDevice()

  if (connecting) {
    return (
      <LanguageProvider setting="system">
        <ConnectPage />
      </LanguageProvider>
    )
  }
  if (failure) {
    return (
      <LanguageProvider setting="system">
        {failure instanceof OpenElsewhere ? <Elsewhere /> : <Failure error={failure} />}
      </LanguageProvider>
    )
  }
  if (!device) {
    return (
      <LanguageProvider setting="system">
        <Rebuilding progress={progress} />
      </LanguageProvider>
    )
  }
  return (
    <DeviceContext.Provider value={device}>
      <LanguageFromSettings>
        <Running device={device} />
      </LanguageFromSettings>
    </DeviceContext.Provider>
  )
}
