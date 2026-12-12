import { Redirect, useGlobalSearchParams } from 'expo-router'
import { NativeTabs } from 'expo-router/unstable-native-tabs'
import { enterDemo, useDemo, useOnboarded, useUnlocked } from '../../lib/store'
import { View } from 'react-native'
import { useColors, type } from '../../lib/theme'
import { T } from '../../lib/ui'
import { usePeerStatus, useTor } from '../../lib/peer-state'

export default function Tabs() {
  const c = useColors()
  // testigo://?demo=1 skips onboarding, for screenshots and design reviews.
  const { demo } = useGlobalSearchParams<{ demo?: string }>()
  if (demo === '1') enterDemo('Frontera Norte')
  const onboarded = useOnboarded()
  const unlocked = useUnlocked()
  const isDemo = useDemo()
  const peer = usePeerStatus()
  const tor = useTor()

  if (!isDemo) {
    // Wait for the peer to say whether this phone has joined, so a member
    // isn't shown onboarding for a moment on launch
    if (!peer.ready || !peer.state)
      return (
        <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          {tor.progress > 0 && tor.progress < 100 && !tor.error ? (
            <T style={type.footnote} color={c.muted}>
              Connecting to Tor {tor.progress}%
            </T>
          ) : null}
        </View>
      )
    if (peer.state.joined && peer.state.hasPins && !unlocked) return <Redirect href="/lock" />
  }
  if (!onboarded && !(peer.state?.joined && peer.state?.hasPins)) return <Redirect href="/onboarding" />

  return (
    <NativeTabs tintColor={c.accent} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: 'square.stack', selected: 'square.stack.fill' }} />
        <NativeTabs.Trigger.Label>Record</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="report">
        <NativeTabs.Trigger.Icon sf={{ default: 'camera', selected: 'camera.fill' }} />
        <NativeTabs.Trigger.Label>Report</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groups">
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} />
        <NativeTabs.Trigger.Label>Groups</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
