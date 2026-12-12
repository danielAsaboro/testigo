import { useState } from 'react'
import { ActionSheetIOS, Alert, ScrollView, StyleSheet, Switch, View } from 'react-native'
import { router } from 'expo-router'
import { useColors, space, type } from '../../lib/theme'
import { chooseDefaultDelay, erase, useDefaultDelay } from '../../lib/store'
import { usePeer } from '../../lib/peer'
import { useGroupName, useJoined, useTor } from '../../lib/peer-state'
import { Group, LargeTitle, Mark, Row, SectionLabel, T } from '../../lib/ui'

const DELAYS = { hours: '1 to 3 hours', tonight: 'After midnight', now: 'None' } as const
const DELAY_KEYS = ['hours', 'tonight', 'now'] as const

export default function Settings() {
  const c = useColors()
  const delay = useDefaultDelay()
  const peer = usePeer()
  const tor = useTor()
  const joined = useJoined()
  const group = useGroupName() || (joined ? 'Set' : 'None')
  const openDelays = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Default publish delay', options: [...DELAY_KEYS.map((k) => DELAYS[k]), 'Cancel'], cancelButtonIndex: DELAY_KEYS.length },
      (i) => {
        if (i >= DELAY_KEYS.length) return
        chooseDefaultDelay(DELAY_KEYS[i])
      }
    )
  const torValue = tor.on ? 'On' : tor.error ? 'Off' : tor.progress < 100 ? `Connecting ${tor.progress}%` : 'Off'
  const [blur, setBlur] = useState(true)

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.page, { paddingTop: space.s }]}
      contentInsetAdjustmentBehavior="automatic">
      <LargeTitle>Settings</LargeTitle>

      <SectionLabel>Safety</SectionLabel>
      <Group>
        <Row icon="lock" title="Unlock PIN" value="Set" onPress={() => router.push('/onboarding/pin?change=1')} />
        <Row icon="lock.trianglebadge.exclamationmark" title="Duress PIN" value="Set" onPress={() => router.push('/onboarding/pin?change=1')} />
        <Row icon="clock.arrow.circlepath" title="Default publish delay" value={DELAYS[delay]} onPress={openDelays} last />
      </Group>

      <SectionLabel>Reading</SectionLabel>
      <Group>
        <Row icon="eye.slash" title="Blur photos until tapped" trailing={<Switch value={blur} onValueChange={setBlur} trackColor={{ true: c.accent }} />} last />
      </Group>

      <SectionLabel>Network</SectionLabel>
      <Group>
        <Row icon="network.badge.shield.half.filled" title="Tor" value={torValue} last />
      </Group>
      {tor.on ? null : (
        <T style={[type.footnote, styles.note]} color={tor.error ? c.bad : c.muted}>
          {tor.error ? `${tor.error}. ` : ''}Seeders and other readers can see your IP address
        </T>
      )}

      <SectionLabel>This device</SectionLabel>
      <Group>
        <Row icon="internaldrive" title="Stored reports" value="None" />
        <Row icon="person.crop.circle" title="Group secret" value={group} />
        <Row
          icon="trash"
          title="Erase Testigo now"
          destructive
          last
          onPress={() =>
            Alert.alert('Erase Testigo?', 'Your group secret and anything unsent are deleted. Published posts stay online', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Erase',
                style: 'destructive',
                onPress: async () => {
                  // Deletes the member secret, followed boards and every copy
                  await peer.call('erase').catch(() => {})
                  await peer.refresh()
                  erase()
                  router.replace('/onboarding')
                }
              }
            ])
          }
        />
      </Group>

      <View style={styles.about}>
        <Mark size={32} />
        <T style={type.footnote} color={c.muted}>
          Testigo 0.1 · research prototype, not audited
        </T>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.page, paddingBottom: 120, maxWidth: 720, width: '100%', alignSelf: 'center' },
  note: { marginTop: space.s, marginHorizontal: space.xs },
  about: { alignItems: 'center', gap: space.s, marginTop: 48 }
})
