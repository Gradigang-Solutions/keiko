import { shell, type LocalNetworkAccess } from './shell'

export type ClosedLocalNetwork = Exclude<LocalNetworkAccess['access'], 'granted'>

export async function closedLocalNetwork(): Promise<ClosedLocalNetwork | null> {
  try {
    const access = (await shell()?.localNetworkAccess())?.access ?? 'granted'
    return access === 'granted' ? null : access
  } catch (error) {
    console.error(error)
    return null
  }
}

export async function askForLocalNetwork(): Promise<void> {
  if ((await closedLocalNetwork()) !== 'ask') return
  await shell()?.askLocalNetwork().catch(console.error)
}
