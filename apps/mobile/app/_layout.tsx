import { Stack } from 'expo-router'
import { Platform, StatusBar } from 'react-native'
import { useColors } from '../lib/theme'
import { PeerProvider } from '../lib/peer'

export default function Root() {
  const c = useColors()
  return (
    <PeerProvider>
      <StatusBar barStyle="default" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg }
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="post/[id]"
          options={{ headerShown: true, headerTransparent: true, title: '', headerBackButtonDisplayMode: 'minimal', headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="verify/[id]"
          options={Platform.OS === 'ios' && Platform.isPad ? { presentation: 'modal' } : { presentation: 'formSheet', sheetAllowedDetents: [0.72, 1], sheetGrabberVisible: true, sheetCornerRadius: 28 }}
        />
        <Stack.Screen name="publish" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="lock" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
    </PeerProvider>
  )
}
