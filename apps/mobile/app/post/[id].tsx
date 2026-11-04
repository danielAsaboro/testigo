import { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useColors, radius, space, type } from '../../lib/theme'
import { verified } from '../../lib/mock'
import { isKey, usePost } from '../../lib/data'
import { usePeer } from '../../lib/peer'
import { setDraft } from '../../lib/store'
import { Button, Card, Glass, HeldBy, Icon, StateView, T } from '../../lib/ui'
import { SealMini } from '../../lib/ui/seal'

export default function PostScreen() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { id } = useLocalSearchParams<{ id: string }>()
  const peer = usePeer()
  const { post, error, open } = usePost(id)
  const [page, setPage] = useState(0)
  const [seeding, setSeeding] = useState(false)
  const [seedBusy, setSeedBusy] = useState(false)
  useEffect(() => {
    if (open) setSeeding(open.seeding)
  }, [open])

  if (!post) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.bg }}>
        {error ? (
          <StateView icon="antenna.radiowaves.left.and.right.slash" title="No one has this post right now" action="Back" onAction={() => router.back()} />
        ) : (
          <StateView icon="arrow.down.circle" title="Finding a copy" />
        )}
      </View>
    )
  }
  const ok = verified(post)

  const toggleSeed = async (on: boolean) => {
    if (!isKey(post.key)) return setSeeding(on)
    setSeedBusy(true)
    setSeeding(on)
    try {
      setSeeding(await peer.call<boolean>('seed', { key: post.key, on }))
    } catch (err: any) {
      setSeeding(!on)
      Alert.alert('Couldn’t keep a copy', err.message)
    } finally {
      setSeedBusy(false)
    }
  }
  const wide = width >= 900
  const mediaWidth = wide ? width * 0.58 : width
  const mediaHeight = wide ? height : Math.min(height * 0.56, width * 1.1)

  const media = post.media.length ? (
    <View style={{ width: mediaWidth, height: mediaHeight, backgroundColor: '#000' }}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / mediaWidth))}>
        {post.media.map((m, i) => (
          <Image key={i} source={m || undefined} style={{ width: mediaWidth, height: mediaHeight }} contentFit="cover" transition={240} />
        ))}
      </ScrollView>
      <View style={[styles.mediaFoot, { bottom: space.l }]}>
        <Glass scheme="dark" style={styles.chip}>
          <HeldBy count={post.heldBy + (seeding ? 1 : 0) - (open?.seeding ? 1 : 0)} onImage />
        </Glass>
        {post.media.length > 1 ? (
          <Glass scheme="dark" style={[styles.chip, { flexDirection: 'row', gap: 6 }]}>
            {post.media.map((_, i) => (
              <View key={i} style={[styles.pageDot, { backgroundColor: i === page ? '#fff' : 'rgba(255,255,255,0.35)' }]} />
            ))}
          </Glass>
        ) : null}
      </View>
    </View>
  ) : (
    <View style={{ height: insets.top + 56 }} />
  )

  const details = (
    <View style={[styles.details, wide && { paddingTop: insets.top + 64 }]}>
      <View style={{ gap: space.s }}>
        <T style={type.title}>{post.what}</T>
        <T style={type.callout} color={c.secondary}>
          {post.where} · {post.when}
        </T>
      </View>

      <Pressable onPress={() => router.push(`/verify/${post.id}`)}>
        {({ pressed }) => (
          <Card style={[styles.verify, { opacity: pressed ? 0.8 : 1, borderColor: ok ? c.line : c.bad }]}>
            <SealMini checks={post.checks} />
            <View style={{ flex: 1, gap: 2 }}>
              <T style={type.headline}>{ok ? 'Verified evidence' : 'Failed a check'}</T>
              <T style={type.footnote} color={ok ? c.secondary : c.bad} numberOfLines={2}>
                {ok ? `From a member of ${post.group} · unchanged${post.checks.some((x) => x.id === 'timestamp') ? ' · timestamped' : ''}` : post.checks.find((x) => !x.ok)?.detail}
              </T>
            </View>
            <Icon name="chevron.right" size={13} color={c.muted} weight="semibold" />
          </Card>
        )}
      </Pressable>

      <Card style={{ gap: space.m }}>
        <View style={styles.between}>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={type.headline}>Keep a copy</T>
            {seeding ? (
              <T style={type.footnote} color={c.secondary}>
                You are now visible on this post’s topic
              </T>
            ) : null}
          </View>
          <Switch value={seeding} disabled={seedBusy} onValueChange={toggleSeed} trackColor={{ true: c.accent }} />
        </View>
      </Card>

      <View style={{ gap: space.m }}>
        <View style={styles.between}>
          <T style={type.headline}>Corroborations</T>
          <T style={type.mono} color={c.muted}>
            {post.corroborations.length}
          </T>
        </View>
        {post.corroborations.length ? (
          post.corroborations.map((k) => (
            <Card key={k.id} style={styles.corro}>
              {k.media ? <Image source={k.media} style={styles.corroImg} contentFit="cover" /> : null}
              <View style={{ flex: 1, gap: space.xs }}>
                <T style={type.callout}>{k.text}</T>
                <T style={type.footnote} color={c.muted}>
                  {k.group} · {k.ago}
                </T>
              </View>
            </Card>
          ))
        ) : null}
      </View>

      <Button
        title="Corroborate"
        icon="plus.bubble"
        kind="secondary"
        onPress={() => {
          setDraft({ parent: isKey(post.key) ? post.key : null })
          router.push('/(tabs)/report')
        }}
      />
      <View style={{ height: insets.bottom + space.xl }} />
    </View>
  )

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        {media}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.section }}>
          {details}
        </ScrollView>
      </View>
    )
  }

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="never">
      {media}
      <View style={{ paddingHorizontal: space.page }}>{details}</View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  mediaFoot: { position: 'absolute', left: space.l, right: space.l, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: { height: 32, paddingHorizontal: space.m, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  pageDot: { width: 6, height: 6, borderRadius: 3 },
  details: { gap: space.xxl, paddingTop: space.xxl },
  verify: { flexDirection: 'row', alignItems: 'center', gap: space.l, padding: space.l },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.l },
  corro: { flexDirection: 'row', gap: space.m, padding: space.l },
  corroImg: { width: 64, height: 64, borderRadius: radius.control }
})
