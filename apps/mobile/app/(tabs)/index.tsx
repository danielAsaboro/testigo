import { useEffect, useState } from 'react'
import { ActionSheetIOS, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useColors, radius, space, type } from '../../lib/theme'
import { Post, regions, verified } from '../../lib/mock'
import { useFeed, useThumb } from '../../lib/data'
import { usePeer } from '../../lib/peer'
import { setState, useStore } from '../../lib/store'
import { Glass, HeldBy, Icon, Skeleton, StateView, T, VerifiedMark, Wordmark } from '../../lib/ui'

type Load = 'loading' | 'ready' | 'empty' | 'offline'

export default function Feed() {
  const c = useColors()
  const { width } = useWindowDimensions()
  const { state } = useLocalSearchParams<{ state?: Load }>()
  const [load, setLoad] = useState<Load>(state || 'loading')
  const [refreshing, setRefreshing] = useState(false)
  const columns = width >= 900 ? 3 : width >= 640 ? 2 : 1
  const gap = space.xl
  const cardWidth = (Math.min(width, 1280) - space.page * 2 - gap * (columns - 1)) / columns

  const demo = useStore((s) => s.demo)
  const feed = useFeed(demo)
  const peer = usePeer()

  useEffect(() => {
    if (state) return setLoad(state)
    if (feed.live) return setLoad(feed.error ? 'offline' : feed.loading ? 'loading' : 'ready')
    if (feed.loading) return setLoad('loading')
    const t = setTimeout(() => setLoad('ready'), 900)
    return () => clearTimeout(t)
  }, [state, feed.live, feed.loading, feed.error])

  const region = useStore((s) => s.region)
  const posts = load === 'ready' ? feed.posts.filter((p) => !p.region || p.region === region) : []
  const showEmpty = load === 'empty' || (load === 'ready' && posts.length === 0)

  const chooseRegion = () =>
    ActionSheetIOS.showActionSheetWithOptions({ options: [...regions, 'Cancel'], cancelButtonIndex: regions.length, title: 'Region' }, (i) => {
      if (i < regions.length) setState({ region: regions[i] })
    })

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.page, { paddingTop: space.s }]}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={c.muted}
          onRefresh={async () => {
            setRefreshing(true)
            // Look every board up again, then fetch the feed
            await peer.call('refresh').catch(() => {})
            await peer.refresh().catch(() => {})
            setRefreshing(false)
          }}
        />
      }
    >
      <View style={styles.header}>
        <Wordmark />
        <Pressable onPress={chooseRegion} accessibilityRole="button" accessibilityLabel={`Region, ${region}`}>
          <Glass interactive style={styles.region}>
            <Icon name="mappin.and.ellipse" size={14} color={c.text} />
            <T style={[type.callout, { fontWeight: '500' }]}>{region}</T>
            <Icon name="chevron.down" size={11} color={c.secondary} weight="semibold" />
          </Glass>
        </Pressable>
      </View>

      {load === 'loading' ? (
        <View style={[styles.grid, { gap }]}>
          {Array.from({ length: columns * 2 }, (_, i) => (
            <View key={i} style={{ width: cardWidth, gap: space.m }}>
              <Skeleton style={{ aspectRatio: 4 / 3, borderRadius: radius.card }} />
              <Skeleton style={{ height: 18, width: '80%' }} />
              <Skeleton style={{ height: 14, width: '45%' }} />
            </View>
          ))}
        </View>
      ) : null}

      {showEmpty ? (
        <StateView
          icon="square.stack"
          title={`Nothing reported in ${region} yet`}
          action="Change region"
          onAction={chooseRegion}
        />
      ) : null}

      {load === 'offline' ? (
        <StateView
          icon="antenna.radiowaves.left.and.right.slash"
          title="Can’t reach anyone"
          action="Try again"
          onAction={() => setLoad('loading')}
        />
      ) : null}

      {posts.length ? (
        <View style={[styles.grid, { gap }]}>
          {posts.map((p) => (
            <PostCard key={p.id} post={p} width={cardWidth} />
          ))}
        </View>
      ) : null}
    </ScrollView>
  )
}

function PostCard({ post, width }: { post: Post; width: number }) {
  const c = useColors()
  const ok = verified(post)
  const thumb = useThumb(post)
  return (
    <Pressable onPress={() => router.push(`/post/${post.id}`)} style={({ pressed }) => [{ width, gap: space.m, opacity: pressed ? 0.85 : 1 }]}>
      {post.media.length ? (
        <View style={[styles.media, { backgroundColor: c.surface }]}>
          {thumb ? <Image source={thumb} style={StyleSheet.absoluteFill} contentFit="cover" transition={240} /> : <Skeleton style={StyleSheet.absoluteFill} />}
          <Glass scheme="dark" style={styles.mediaChip}>
            <HeldBy count={post.heldBy} onImage />
          </Glass>
          {post.media.length > 1 ? (
            <Glass scheme="dark" style={styles.count}>
              <Icon name="photo.on.rectangle" size={12} color="#fff" />
              <T style={[type.footnote, { fontWeight: '500' }]} color="#fff">
                {post.media.length}
              </T>
            </Glass>
          ) : null}
        </View>
      ) : (
        <View style={[styles.media, styles.textOnly, { backgroundColor: c.surface, borderColor: ok ? c.line : c.bad }]}>
          <Icon name={ok ? 'text.quote' : 'exclamationmark.triangle'} size={22} color={ok ? c.muted : c.bad} />
          <T style={[type.title, { marginTop: space.m }]} numberOfLines={3}>
            {post.what}
          </T>
          <View style={{ flex: 1 }} />
          <HeldBy count={post.heldBy} />
        </View>
      )}
      <View style={{ gap: space.xs }}>
        {post.media.length ? (
          <T style={type.headline} numberOfLines={2}>
            {post.what}
          </T>
        ) : null}
        <View style={styles.meta}>
          <T style={type.footnote} color={c.secondary} numberOfLines={1}>
            {[post.where, post.ago].filter(Boolean).join(' · ')}
          </T>
          <VerifiedMark ok={ok} />
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.page, paddingBottom: 120, maxWidth: 1280, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56, marginBottom: space.l },
  region: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  media: { aspectRatio: 4 / 3, borderRadius: radius.card, overflow: 'hidden' },
  textOnly: { padding: space.xl, borderWidth: StyleSheet.hairlineWidth },
  mediaChip: { position: 'absolute', left: space.m, bottom: space.m, height: 32, paddingHorizontal: space.m, borderRadius: 16, justifyContent: 'center' },
  count: { position: 'absolute', right: space.m, top: space.m, height: 28, paddingHorizontal: 10, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }
})
