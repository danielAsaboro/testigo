import { useEffect, useRef, useState } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useColors, radius, space, type } from '../lib/theme'
import { discard, finalBytes, prepare } from '../lib/media'
import { Draft, resetDraft, useDemo, useDraft, useRegion } from '../lib/store'
import { usePeer } from '../lib/peer'
import { useJoined, usePublishStage } from '../lib/peer-state'
import { Button, Group, Icon, Mark, T } from '../lib/ui'

// Mirrors the real pipeline: media.js, then @testigo/authorship, then tor.js
// and uploader.js, then post.wipe() once the seeder answers "stored".
const STAGES = [
  { title: 'Cleaning media', ms: 1200 },
  { title: 'Proving membership', ms: 1600 },
  { title: 'Connecting through Tor', ms: 1800 },
  { title: 'Uploading', ms: 2600 },
  { title: 'Seeder confirmed', ms: 900 },
  { title: 'Wiped from this device', ms: 700 }
]

// The peer's stage names, in order (src/phone.js publish)
const LIVE = ['clean', 'prove', 'connect', 'upload', 'confirmed', 'wipe']

// The cleaned copies made in the Clean step (lib/media.ts): photos with
// faces blurred, videos re-encoded without sound or metadata.
async function readMedia(d: Draft) {
  return Promise.all(
    d.media.map(async (uri, i) => {
      const prepared = d.prepared[uri] || (await prepare(uri))
      const base64 = await finalBytes(prepared, d.unblurred[uri])
      discard(prepared)
      return prepared.video
        ? { name: `clip-${i + 1}.mp4`, type: 'video/mp4', base64 }
        : { name: `photo-${i + 1}.jpg`, type: 'image/jpeg', base64 }
    })
  )
}

export default function Publish() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { state } = useLocalSearchParams<{ state?: 'error' | 'done' }>()
  const draft = useDraft()
  const demo = useDemo()
  const region = useRegion()
  const peer = usePeer()
  const joined = useJoined()
  const peerStage = usePublishStage()
  // Real when this phone is a member and no state is forced for a screenshot
  const live = !state && !demo && joined
  const [stage, setStage] = useState(state === 'done' ? STAGES.length : state === 'error' ? 2 : 0)
  const [failed, setFailed] = useState(state === 'error')
  const [reason, setReason] = useState('')
  const [progress, setProgress] = useState(0)
  const done = stage >= STAGES.length
  const started = useRef(false)

  const send = async (d: Draft, allowSmallGroup = false) => {
    setFailed(false)
    setStage(0)
    try {
      const media = await readMedia(d)
      await peer.call('publish', { draft: { what: d.what, where: d.where, region, when: d.when, tags: [], parent: d.parent, delay: d.delay, allowSmallGroup, media } })
      setStage(STAGES.length)
      peer.refresh()
    } catch (err: any) {
      setReason(err.message)
      setFailed(true)
      // A proof hides the author among the group's members and no further.
      // With very few of them, say so and let the author decide.
      if (!allowSmallGroup && /^Only \d+ (person is|people are) in this group/.test(err.message)) {
        Alert.alert('This group is very small', err.message + ' Wait until more people have joined, or send it knowing that.', [
          { text: 'Don’t send', style: 'cancel' },
          { text: 'Send anyway', style: 'destructive', onPress: () => send(d, true) }
        ])
      }
    }
  }

  useEffect(() => {
    if (!live || started.current) return
    started.current = true
    send(draft)
  }, [live])

  useEffect(() => {
    if (!live || !peerStage) return
    const i = LIVE.indexOf(peerStage)
    if (i >= 0) setStage((s) => Math.max(s, peerStage === 'wipe' ? 4 : i))
  }, [peerStage, live])

  useEffect(() => {
    if (live) return
    if (done) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      return
    }
    if (failed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      return
    }
    if (STAGES[stage].title === 'Uploading') {
      const iv = setInterval(() => setProgress((p) => Math.min(1, p + 0.04)), STAGES[stage].ms / 25)
      const t = setTimeout(() => setStage((s) => s + 1), STAGES[stage].ms)
      return () => {
        clearInterval(iv)
        clearTimeout(t)
      }
    }
    const t = setTimeout(() => setStage((s) => s + 1), STAGES[stage].ms)
    return () => clearTimeout(t)
  }, [stage, done, failed])

  // Back to the feed, not to the Report tab the user came from
  const close = () => {
    resetDraft()
    router.dismissAll()
    router.navigate('/(tabs)')
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.page, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + space.xxl }]}>
      <View style={styles.hero}>
        <View style={[styles.mark, { backgroundColor: c.surface, borderColor: failed ? c.bad : c.line }]}>
          <Mark size={56} color={failed ? c.bad : done ? c.accent : c.muted} />
        </View>
        <T style={[type.display, { textAlign: 'center' }]}>{done ? 'Sent' : failed ? 'Couldn’t reach a seeder' : 'Sending your report'}</T>
        <T style={[type.callout, { textAlign: 'center', maxWidth: 420 }]} color={c.secondary}>
          {done && live
            ? draft.delay === 'now'
              ? 'A seeder holds it now, and nothing is left on this phone'
              : draft.delay === 'tonight'
                ? 'A seeder holds it and lists it after midnight. Nothing is left on this phone'
                : 'A seeder holds it and lists it in 1 to 3 hours. Nothing is left on this phone'
            : done
            ? draft.delay === 'now'
              ? 'It is public now. Three seeders hold it'
              : 'Goes public in about 2 hours'
            : failed
              ? live
                ? reason
                : 'Your report stays encrypted in memory until it sends or you close the app'
              : 'Keep Testigo open. You can lock your phone'}
        </T>
      </View>

      <Group>
        {STAGES.map((s0, i) => {
          // Phones have no Tor client yet: the live path reaches the seeder directly
          const s = live && s0.title === 'Connecting through Tor' ? { ...s0, title: 'Connecting to a seeder' } : s0
          const st = i < stage ? 'done' : i === stage ? (failed ? 'bad' : 'now') : 'next'
          return (
            <View key={s0.title} style={[styles.stage, i < STAGES.length - 1 && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <View style={styles.stageIcon}>
                <Icon
                  name={st === 'done' ? 'checkmark.circle.fill' : st === 'bad' ? 'exclamationmark.circle.fill' : st === 'now' ? 'circle.dotted' : 'circle'}
                  size={20}
                  color={st === 'done' ? c.good : st === 'bad' ? c.bad : st === 'now' ? c.accent : c.muted}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.between}>
                  <T style={type.callout} color={st === 'next' ? c.muted : c.text}>
                    {s.title}
                  </T>
                  {s.title === 'Uploading' && st !== 'next' && !live ? (
                    <T style={type.mono} color={c.secondary}>
                      {Math.round((st === 'done' ? 1 : progress) * 100)}%
                    </T>
                  ) : null}
                </View>
                {s.title === 'Uploading' && st === 'now' && !live ? (
                  <View style={[styles.bar, { backgroundColor: c.raised }]}>
                    <View style={[styles.barFill, { backgroundColor: c.accent, width: `${progress * 100}%` }]} />
                  </View>
                ) : null}
              </View>
            </View>
          )
        })}
      </Group>

      <View style={styles.actions}>
        {done ? <Button title="Done" onPress={close} /> : null}
        {failed ? (
          <>
            <Button
              title="Try another seeder"
              icon="arrow.clockwise"
              onPress={() => {
                if (live) return send(draft)
                setFailed(false)
                setStage(2)
              }}
            />
            <Button title="Discard report" kind="destructive" onPress={close} />
          </>
        ) : null}
        {!done && !failed && !live ? <Button title="Cancel" kind="secondary" onPress={close} /> : null}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.page, gap: space.section, maxWidth: 600, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', gap: space.m },
  mark: { width: 104, height: 104, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, marginBottom: space.s },
  stage: { flexDirection: 'row', gap: space.m, padding: space.l },
  stageIcon: { width: 24, paddingTop: 1 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bar: { height: 4, borderRadius: 2, marginTop: space.s, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  actions: { gap: space.m }
})
