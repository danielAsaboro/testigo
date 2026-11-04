// The six-digit pad used to set PINs and to unlock. Digits live in a ref as
// well as state: two taps inside one render would otherwise both read the
// same old value and one would be lost. Taps that arrive while a full PIN is
// being handled are kept and typed into the next step, not dropped.
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { useColors, space } from '../theme'
import { Icon, T } from './index'

export const PIN_LENGTH = 6

export function usePinPad(onComplete: (pin: string) => void | Promise<void>) {
  const [digits, setDigits] = useState('')
  const typed = useRef('')
  const busy = useRef(false)
  const queued = useRef<string[]>([])
  const complete = useRef(onComplete)
  complete.current = onComplete

  const type = (d: string) => {
    const next = (typed.current + d).slice(0, PIN_LENGTH)
    typed.current = next
    setDigits(next)
    if (next.length < PIN_LENGTH) return
    busy.current = true
    // A beat so the sixth dot shows filled before the step changes
    setTimeout(async () => {
      try {
        await complete.current(next)
      } finally {
        typed.current = ''
        setDigits('')
        busy.current = false
        // Replay early taps into the next step; stop if they fill another PIN
        const rest = queued.current.splice(0)
        for (let i = 0; i < rest.length; i++) {
          if (busy.current) {
            queued.current.push(...rest.slice(i))
            break
          }
          type(rest[i])
        }
      }
    }, 120)
  }

  const press = (d: string) => {
    Haptics.selectionAsync()
    if (busy.current) queued.current.push(d)
    else type(d)
  }

  const back = () => setDigits((typed.current = typed.current.slice(0, -1)))
  return { digits, press, back }
}

export function PinDots({ count, color }: { count: number; color: string }) {
  const c = useColors()
  return (
    <View style={styles.dots}>
      {Array.from({ length: PIN_LENGTH }, (_, i) => (
        <View key={i} style={[styles.dot, { borderColor: c.secondary, backgroundColor: i < count ? color : 'transparent' }]} />
      ))}
    </View>
  )
}

export function PinPad({ onDigit, onBack }: { onDigit: (d: string) => void; onBack: () => void }) {
  const c = useColors()
  return (
    <View style={styles.pad}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
        k === '' ? (
          <View key={i} style={styles.key} />
        ) : (
          <Pressable
            key={i}
            accessibilityLabel={k === '⌫' ? 'Delete' : k}
            onPress={() => (k === '⌫' ? onBack() : onDigit(k))}
            style={({ pressed }) => [styles.key, k !== '⌫' && { backgroundColor: pressed ? c.raised : c.surface }]}
          >
            {k === '⌫' ? (
              <Icon name="delete.left" size={22} color={c.text} />
            ) : (
              <T style={{ fontSize: 30, lineHeight: 36, fontWeight: '400', fontVariant: ['tabular-nums'] }}>{k}</T>
            )}
          </Pressable>
        )
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: space.l, justifyContent: 'center', marginTop: space.xl },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.l, maxWidth: 320, alignSelf: 'center' },
  key: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' }
})
