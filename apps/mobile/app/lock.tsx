import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useColors, space, type } from '../lib/theme'
import { setState } from '../lib/store'
import { usePeer } from '../lib/peer'
import { Mark, T } from '../lib/ui'
import { PinDots, PinPad, usePinPad } from '../lib/ui/pin'

// Shown on every launch once PINs are set. The duress PIN looks exactly like
// the unlock PIN to whoever is watching: the peer erases everything, and the
// app opens as if freshly installed.
export default function Lock() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const peer = usePeer()
  const [wrong, setWrong] = useState(false)

  const { digits, press, back } = usePinPad(async (pin) => {
    const res = await peer.call<'unlock' | 'wrong'>('checkPin', { pin })
    if (res === 'wrong') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      return setWrong(true)
    }
    // After the duress PIN the peer is empty: open as a fresh install would
    const state = await peer.call<{ joined: boolean }>('state')
    await peer.refresh()
    if (!state.joined) {
      setState({ unlocked: true, onboarded: false, group: null })
      return router.replace('/onboarding')
    }
    setState({ unlocked: true, onboarded: true })
    router.replace('/')
  })

  return (
    <View style={[styles.page, { backgroundColor: c.bg, paddingTop: insets.top + 96, paddingBottom: insets.bottom + space.xxl }]}>
      <View style={{ alignItems: 'center', gap: space.l }}>
        <Mark size={44} />
        <T style={type.title}>{wrong ? 'Wrong PIN' : 'Enter PIN'}</T>
      </View>
      <PinDots count={digits.length} color={wrong ? c.bad : c.text} />
      <View style={{ flex: 1 }} />
      <PinPad
        onDigit={(d) => {
          setWrong(false)
          press(d)
        }}
        onBack={back}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: space.page, gap: space.section }
})
