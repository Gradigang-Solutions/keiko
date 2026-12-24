import { AppSignInPage } from '@/pages/appSignIn/AppSignInPage'
import { ConnectPage } from '@/pages/connect/ConnectPage'
import { PreviewPage } from '@/pages/preview/PreviewPage'
import { DeviceContext } from '@/shared/hooks/device/useDevice'
import { LanguageFromSettings, LanguageProvider } from './LanguageProvider'
import { Running } from './running/Running'
import { connecting, previewing, signingInApp } from './startup/boot'
import { Elsewhere } from './startup/Elsewhere'
import { Failure } from './startup/Failure'
import { Rebuilding } from './startup/Rebuilding'
import { OpenElsewhere } from './startup/tabLock'
import { useStartedDevice } from './startup/useStartedDevice'

export function App() {
  const { device, progress, failure } = useStartedDevice()

  if (connecting || signingInApp || previewing) {
    return (
      <LanguageProvider setting="system">
        {connecting ? <ConnectPage /> : previewing ? <PreviewPage /> : <AppSignInPage />}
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
