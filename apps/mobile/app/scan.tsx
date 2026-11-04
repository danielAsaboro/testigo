import { useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { space } from '../lib/theme'
import { Button, Glass, StateView } from '../lib/ui'

// Reads an invite QR and hands the code back to the join screen.
export default function Scan() {
  const insets = useSafeAreaInsets()
  const [permission, request] = useCameraPermissions()
  const done = useRef(false)

  const close = (
    <View style={[styles.close, { paddingBottom: insets.bottom + space.xxl }]}>
      <Glass scheme="dark" style={styles.closeGlass}>
        <Button title="Cancel" kind="plain" onPress={() => router.back()} />
      </Glass>
    </View>
  )

  if (!permission) return <View style={styles.page} />

  if (!permission.granted) {
    return (
      <View style={[styles.page, { justifyContent: 'center' }]}>
        <StateView
          icon="camera"
          title="Camera access is off"
          action={permission.canAskAgain ? 'Allow camera' : undefined}
          onAction={permission.canAskAgain ? request : undefined}
        />
        {close}
      </View>
    )
  }

  return (
    <View style={styles.page}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !data.startsWith('tg-')) return
          done.current = true
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          router.dismissTo({ pathname: '/onboarding/join', params: { code: data } })
        }}
      />
      <View style={styles.frame} pointerEvents="none" />
      {close}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '30%',
    width: 260,
    height: 260,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)'
  },
  close: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  closeGlass: { borderRadius: 26, paddingHorizontal: space.s }
})
