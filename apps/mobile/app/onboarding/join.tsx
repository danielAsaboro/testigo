import { useEffect, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useColors, radius, space, type } from '../../lib/theme'
import { group as demoGroup } from '../../lib/mock'
import { GroupInfo, usePeer } from '../../lib/peer'
import { setState } from '../../lib/store'
import { Button, Card, Icon, T } from '../../lib/ui'

type Phase = 'idle' | 'checking' | 'joined' | 'error'

export default function Join() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { state, code: scanned } = useLocalSearchParams<{ state?: Phase; code?: string }>()
  const [code, setCode] = useState(state === 'joined' ? 'tg-frontera-7KQ2-M9XD' : '')
  const [phase, setPhase] = useState<Phase>(state || 'idle')
  const [failure, setFailure] = useState('')
  const [joined, setJoined] = useState<GroupInfo | null>(null)
  const peer = usePeer()
  const group = joined
    ? { name: joined.name, members: joined.commitments.length, editors: joined.editors, dailyLimit: joined.dailyLimit }
    : { ...demoGroup, members: demoGroup.members + 1 }

  // An invite arrives from the scanner or a testigo://onboarding/join?code= link
  useEffect(() => {
    if (scanned) setCode(scanned)
  }, [scanned])

  // The phone makes its Semaphore identity, reaches the editors over the
  // invite's board and sends its commitment (src/phone.js join)
  const check = async () => {
    setPhase('checking')
    try {
      const g = await peer.call<GroupInfo>('join', { code: code.trim() })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setJoined(g)
      setState({ group: g.name, demo: false })
      peer.refresh()
      setPhase('joined')
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setFailure(err.message)
      setPhase('error')
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + space.xxl }]} keyboardShouldPersistTaps="handled">
        <T style={type.display}>Join your group</T>

        {phase === 'joined' ? (
          <Card style={{ gap: space.l, borderColor: c.good }}>
            <View style={styles.rowCenter}>
              <Icon name="checkmark.circle.fill" size={22} color={c.good} />
              <T style={type.headline}>You’re in {group.name}</T>
            </View>
            <View style={styles.stats}>
              <Stat value={String(group.members)} label="members" />
              <Stat value={String(group.editors)} label="editors" />
              <Stat value={String(group.dailyLimit)} label="posts a day" />
            </View>
          </Card>
        ) : (
          <View style={{ gap: space.l }}>
            <Button title="Scan invite" icon="qrcode.viewfinder" kind="secondary" onPress={() => router.push('/scan')} />
            <View style={styles.rowCenter}>
              <View style={[styles.rule, { backgroundColor: c.line }]} />
              <T style={type.footnote} color={c.muted}>
                or
              </T>
              <View style={[styles.rule, { backgroundColor: c.line }]} />
            </View>
            <TextInput
              value={code}
              onChangeText={(v) => {
                setCode(v)
                if (phase === 'error') setPhase('idle')
              }}
              placeholder="tg-…"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              blurOnSubmit
              style={[type.mono, styles.input, { color: c.text, backgroundColor: c.surface, borderColor: phase === 'error' ? c.bad : c.line }]}
            />
            {phase === 'error' ? (
              <View style={styles.rowCenter}>
                <Icon name="exclamationmark.circle.fill" size={16} color={c.bad} />
                <T style={[type.footnote, { flex: 1 }]} color={c.bad}>
                  {/invite/i.test(failure) ? `${failure}. Ask an editor for a new one` : failure || 'This invite isn’t valid'}
                </T>
              </View>
            ) : null}
            {phase === 'checking' ? (
              <View style={styles.rowCenter}>
                <ActivityIndicator color={c.muted} />
                <T style={type.footnote} color={c.secondary}>
                  Checking invite
                </T>
              </View>
            ) : null}
          </View>
        )}

        <View style={{ flex: 1 }} />
        {phase === 'joined' ? (
          <Button title="Continue" onPress={() => router.push('/onboarding/pin')} />
        ) : (
          <Button title="Join" disabled={code.length < 6} loading={phase === 'checking'} onPress={check} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  const c = useColors()
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T style={[type.title, { fontVariant: ['tabular-nums'] }]}>{value}</T>
      <T style={type.footnote} color={c.muted}>
        {label}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: space.page, gap: space.section, maxWidth: 560, width: '100%', alignSelf: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  input: { minHeight: 52, paddingVertical: 15, borderRadius: radius.control, borderWidth: 1, paddingHorizontal: space.l, fontSize: 16 },
  stats: { flexDirection: 'row', gap: space.l }
})
