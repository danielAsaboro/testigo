// tor, inside the app (iCepa's Tor.framework), as a client with a SOCKS port
// on 127.0.0.1. start() resolves once tor has bootstrapped.
import { requireNativeModule, type EventSubscription } from 'expo-modules-core'

export type TorStatus = { progress: number; socksPort: number; error: string | null }

type Native = {
  start(socksPort: number): Promise<{ socksPort: number }>
  status(): TorStatus
  addListener(event: 'status', listener: (s: TorStatus) => void): EventSubscription
}

const native = requireNativeModule<Native>('TorClient')

export const startTor = (socksPort: number) => native.start(socksPort)
export const torStatus = () => native.status()
export const onTorStatus = (listener: (s: TorStatus) => void) => native.addListener('status', listener)
