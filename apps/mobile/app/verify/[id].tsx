import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import * as Haptics from 'expo-haptics'
import * as Clipboard from 'expo-clipboard'
import { useColors, space, type } from '../../lib/theme'
import { shortKey, verified } from '../../lib/mock'
import { isKey, usePost } from '../../lib/data'
import { Button, Group, Icon, T } from '../../lib/ui'
import { ArcState, Seal } from '../../lib/ui/seal'

// Shows the checks in order so the reader sees what each one means. For a
// real post the phone re-fetches the drive and re-runs every check first
// (lib/data usePost); the reveal is paced for the eye after that.
export default function Verify() {
  const c = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { post: loaded, open, error } = usePost(id)
  const [step, setStep] = useState(0)
  const checked = !isKey(id) || !!open
  const post = loaded && checked ? loaded : null
  const total = post ? post.checks.length : 3
  const done = !!post && step >= total
  const ok = !!post && verified(post)

  useEffect(() => {
    if (!post) return
    if (done) {
      Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)
      return
    }
    const t = setTimeout(() => setStep((s) => s + 1), step === 3 ? 1100 : 650)
    return () => clearTimeout(t)
  }, [step, done, ok, !!post])

  const states: ArcState[] = post
    ? post.checks.map((x, i) => (i < step ? (x.ok ? 'ok' : 'bad') : i === step ? 'checking' : 'pending'))
    : Array.from({ length: total }, (): ArcState => (error ? 'bad' : 'checking'))

  if (!post) {
    return (
      <View style={[styles.page, styles.hero, { flex: 1, justifyContent: 'center' }]}>
        <Seal states={states} size={200} />
        <T style={[type.title, { textAlign: 'center' }]}>{error ? 'No one has this post right now' : 'Fetching the post'}</T>
      </View>
    )
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.page}>
      <View style={styles.hero}>
        <Seal states={states} size={200} />
        <T style={[type.title, { textAlign: 'center' }]}>{!done ? 'Checking' : ok ? 'This evidence holds up' : 'Do not trust this post'}</T>
      </View>

      <Group>
        {post.checks.map((x, i) => {
          const s = states[i]
          return (
            <View key={x.id} style={[styles.check, i < post.checks.length - 1 && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <View style={styles.checkIcon}>
                <Icon
                  name={s === 'ok' ? 'checkmark.circle.fill' : s === 'bad' ? 'xmark.octagon.fill' : s === 'checking' ? 'circle.dotted' : 'circle'}
                  size={20}
                  color={s === 'ok' ? c.good : s === 'bad' ? c.bad : s === 'checking' ? c.accent : c.muted}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T style={type.callout} color={s === 'pending' ? c.muted : c.text}>
                  {x.title}
                </T>
                <T style={type.footnote} color={c.muted}>
                  {x.detail}
                </T>
              </View>
            </View>
          )
        })}
      </Group>

      <View style={styles.keyRow}>
        <View style={{ gap: 2 }}>
          <T style={type.footnote} color={c.muted}>
            Post key
          </T>
          <T style={type.mono} color={c.secondary} selectable>
            {shortKey(post.key)}
          </T>
        </View>
        <Button
          title="Copy"
          kind="plain"
          icon="doc.on.doc"
          onPress={() => {
            Clipboard.setStringAsync(post.key)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          }}
        />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { padding: space.page, paddingTop: space.section, gap: space.xxl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', gap: space.m },
  check: { flexDirection: 'row', gap: space.m, padding: space.l, alignItems: 'flex-start' },
  checkIcon: { width: 24, paddingTop: 1 },
  keyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs }
})
