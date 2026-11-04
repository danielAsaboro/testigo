import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useColors, space, type } from '../../lib/theme'
import { setState } from '../../lib/store'
import { Button, Icon, T } from '../../lib/ui'
import { PinDots, PinPad, usePinPad } from '../../lib/ui/pin'
import { usePeer } from '../../lib/peer'

type Phase = 'unlock' | 'duress' | 'confirm' | 'ready'

const COPY: Record<Phase, { title: string; body: string }> = {
  unlock: { title: 'Choose an unlock PIN', body: '' },
  duress: { title: 'Choose a duress PIN', body: 'If you’re forced to open the app, enter this instead. It erases Testigo and your group secret, then opens an empty app' },
  confirm: { title: 'Enter the duress PIN again', body: '' },
  ready: { title: 'Ready', body: '' }
}

export default function Pin() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  // change=1 when opened from Settings: set both PINs again, then go back
  const { change } = useLocalSearchParams<{ change?: string }>()
  const [phase, setPhase] = useState<Phase>('unlock')
  const [codes, setCodes] = useState<{ unlock?: string; duress?: string }>({})
  const [error, setError] = useState('')
  const peer = usePeer()

  const { digits, press, back } = usePinPad(async (next) => {
    setError('')
    if (phase === 'unlock') {
      setCodes({ unlock: next })
      setPhase('duress')
    } else if (phase === 'duress') {
      if (next === codes.unlock) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        setError('Use a different PIN from your unlock PIN')
      } else {
        setCodes({ ...codes, duress: next })
        setPhase('confirm')
      }
    } else if (phase === 'confirm') {
      if (next !== codes.duress) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        setError('Those didn’t match. Try again')
        return
      }
      // Only salted hashes are kept, in the worklet's state, which the
      // duress PIN deletes along with everything else
      await peer.call('setPins', { unlock: codes.unlock, duress: next }).catch(() => {})
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      if (change) return router.back()
      setPhase('ready')
    }
  })

  if (phase === 'ready') {
    return (
      <View style={[styles.page, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + space.xxl }]}>
        <View style={{ gap: space.m }}>
          <T style={type.display}>This phone keeps almost nothing</T>
        </View>
        <View style={{ gap: space.xl }}>
          <Fact icon="tray" text="No contacts, no history, no list of who is in your group" />
          <Fact icon="trash" text="Reports are deleted the moment a seeder holds them" />
          <Fact icon="lock.shield" text="Your duress PIN erases the rest" />
          <Fact icon="exclamationmark.triangle" text="Testigo is a research prototype and hasn’t been audited" />
        </View>
        <View style={{ flex: 1 }} />
        <Button
          title="Open Testigo"
          onPress={() => {
            setState({ onboarded: true, unlocked: true })
            router.dismissAll()
            router.replace('/')
          }}
        />
      </View>
    )
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + space.xxl }]}>
      <View style={{ gap: space.m }}>
        <T style={type.display}>{COPY[phase].title}</T>
        {error || COPY[phase].body ? (
          <T style={type.callout} color={error ? c.bad : c.secondary}>
            {error || COPY[phase].body}
          </T>
        ) : null}
      </View>

      <PinDots count={digits.length} color={phase === 'unlock' ? c.text : c.accent} />

      <View style={{ flex: 1 }} />

      <PinPad onDigit={press} onBack={back} />
    </View>
  )
}

function Fact({ icon, text }: { icon: any; text: string }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.m }}>
      <View style={{ width: 24, paddingTop: 2 }}>
        <Icon name={icon} size={18} />
      </View>
      <T style={[type.body, { flex: 1 }]} color={c.secondary}>
        {text}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: space.page, gap: space.section, maxWidth: 560, width: '100%', alignSelf: 'center' }
})
