import { StyleSheet, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { radius, space, type } from '../../lib/theme'
import { photos } from '../../lib/mock'
import { Button, Glass, T, Wordmark } from '../../lib/ui'

export default function Welcome() {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const panelWidth = Math.min(width - space.page * 2, 520)

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Image source={photos.overpass} style={StyleSheet.absoluteFill} contentFit="cover" transition={400} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,9,10,0.35)' }]} />

      <View style={[styles.top, { paddingTop: insets.top + space.l }]}>
        <Glass scheme="dark" style={styles.logo}>
          <Wordmark size={18} color="#fff" />
        </Glass>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.xxl }]}>
        <Glass scheme="dark" style={[styles.panel, { width: panelWidth }]}>
          <T style={type.display} color="#fff">
            Evidence that outlives its author
          </T>
          <Button title="Get started" onPress={() => router.push('/onboarding/join')} />
        </Glass>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.page, alignItems: 'flex-start' },
  logo: { height: 44, paddingHorizontal: space.l, borderRadius: 22, justifyContent: 'center' },
  bottom: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: space.page },
  panel: { borderRadius: radius.sheet, padding: space.xxl, gap: space.xxl }
})
