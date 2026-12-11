import { useState } from 'react'
import { ScrollView, StyleSheet, Switch, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useColors, radius, space, type } from '../../lib/theme'
import { curators as initial, group as demoGroup } from '../../lib/mock'
import { usePeerState } from '../../lib/peer'
import { useStore } from '../../lib/store'
import { Button, Card, Group, Icon, LargeTitle, Row, SectionLabel, StateView, T } from '../../lib/ui'

export default function Groups() {
  const c = useColors()
  const { state } = useLocalSearchParams<{ state?: 'none' }>()
  const [curators, setCurators] = useState(initial)
  const { demo, onboarded } = useStore((s) => ({ demo: s.demo, onboarded: s.onboarded }))
  const peer = usePeerState((s) => ({ ready: s.ready, state: s.state }))
  const real = !demo ? peer.state?.group : null
  const group = real
    ? {
        name: real.name,
        members: real.count,
        editors: real.editors,
        dailyLimit: real.dailyLimit,
        postsToday: real.dailyLimit - (peer.state?.slotsLeft ?? real.dailyLimit),
        rootUpdated: new Date(real.updatedAt).toTimeString().slice(0, 5)
      }
    : demoGroup
  const none = state === 'none' || (!demo && peer.ready && peer.state && !peer.state.joined && peer.state.boards.length === 0 && !onboarded)
  const used = group.postsToday / group.dailyLimit

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[styles.page, { paddingTop: space.s }]}
      contentInsetAdjustmentBehavior="automatic">
      <LargeTitle>Groups</LargeTitle>

      {none ? (
        <StateView
          icon="person.3"
          title="You’re not in a group yet"
          action="Add an invite"
          onAction={() => router.push('/onboarding/join')}
        />
      ) : (
        <>
          <Card style={{ gap: space.xl }}>
            <View style={styles.between}>
              <View style={{ gap: 2 }}>
                <T style={type.title}>{group.name}</T>
              </View>
              <View style={[styles.badge, { backgroundColor: c.raised }]}>
                <Icon name="checkmark.seal.fill" size={13} color={c.good} />
                <T style={[type.footnote, { fontWeight: '500' }]}>{real && !real.member ? 'Waiting for editors' : 'Vetted member'}</T>
              </View>
            </View>

            <View style={{ gap: space.s }}>
              <View style={styles.between}>
                <T style={type.callout}>Posts today</T>
                <T style={type.mono} color={c.secondary}>
                  {group.postsToday} of {group.dailyLimit}
                </T>
              </View>
              <View style={[styles.bar, { backgroundColor: c.raised }]}>
                <View style={[styles.barFill, { width: `${used * 100}%`, backgroundColor: c.accent }]} />
              </View>
            </View>

            <View style={styles.stats}>
              <Stat value={String(group.members)} label="members" />
              <Stat value={String(group.editors)} label="editors" />
              <Stat value={group.rootUpdated.replace(/^Today, /, '')} label="membership updated" />
            </View>
          </Card>

          {/* Other groups to follow come from sample data until boards can list them */}
          {!real ? <SectionLabel>Groups you trust</SectionLabel> : null}
          {!real ? <Group>
            {curators.map((k, i) => (
              <Row
                key={k.name}
                icon="person.2"
                title={k.name}
                value={`${k.members}`}
                last={i === curators.length - 1}
                trailing={
                  <Switch
                    value={k.following}
                    trackColor={{ true: c.accent }}
                    onValueChange={(v) => setCurators(curators.map((x) => (x.name === k.name ? { ...x, following: v } : x)))}
                  />
                }
              />
            ))}
          </Group> : null}

          <View style={{ marginTop: space.section, gap: space.m }}>
            <Button title="Add another group" icon="plus" kind="secondary" onPress={() => router.push('/onboarding/join')} />
          </View>
        </>
      )}
    </ScrollView>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  const c = useColors()
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T style={[type.headline, { fontVariant: ['tabular-nums'] }]}>{value}</T>
      <T style={type.footnote} color={c.muted}>
        {label}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.page, paddingBottom: 120, maxWidth: 720, width: '100%', alignSelf: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: radius.pill },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: space.l }
})
