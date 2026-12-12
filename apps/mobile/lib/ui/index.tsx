import { ReactNode, useEffect, useRef } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import { SymbolView, SFSymbol } from 'expo-symbols'
import * as Haptics from 'expo-haptics'
import Svg, { Circle, Path } from 'react-native-svg'
import { useColors, radius, space, type } from '../theme'

const glass = isLiquidGlassAvailable()

// Liquid Glass where the OS has it, a quiet raised surface where it doesn't.
export function Glass({
  children,
  style,
  interactive,
  tint,
  scheme = 'auto'
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  interactive?: boolean
  tint?: string
  // 'dark' for glass floating over photos, so white text stays readable
  scheme?: 'auto' | 'light' | 'dark'
}) {
  const c = useColors()
  if (glass) {
    // colorScheme alone doesn't darken glass over a bright photo, so tint it ink
    const tintColor = tint ?? (scheme === 'dark' ? 'rgba(13,14,16,0.55)' : undefined)
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} tintColor={tintColor} colorScheme={scheme} style={style}>
        {children}
      </GlassView>
    )
  }
  const bg = scheme === 'dark' ? 'rgba(20,21,24,0.72)' : c.raised
  return <View style={[{ backgroundColor: bg, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }, style]}>{children}</View>
}

export function Icon({ name, size = 18, color, weight = 'regular' }: { name: SFSymbol; size?: number; color?: string; weight?: 'regular' | 'medium' | 'semibold' }) {
  const c = useColors()
  return <SymbolView name={name} size={size} tintColor={color || c.secondary} weight={weight} />
}

export function T({ style, children, color, numberOfLines, selectable }: { style?: StyleProp<TextStyle>; children: ReactNode; color?: string; numberOfLines?: number; selectable?: boolean }) {
  const c = useColors()
  return (
    <Text style={[type.body, { color: color || c.text }, style]} numberOfLines={numberOfLines} selectable={selectable}>
      {children}
    </Text>
  )
}

type ButtonKind = 'primary' | 'secondary' | 'plain' | 'destructive'

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style
}: {
  title: string
  onPress?: () => void
  kind?: ButtonKind
  icon?: SFSymbol
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const c = useColors()
  const bg = kind === 'primary' ? c.accent : kind === 'secondary' ? c.raised : 'transparent'
  const fg = kind === 'primary' ? c.onAccent : kind === 'destructive' ? c.bad : kind === 'plain' ? c.accentInk : c.text
  return (
    <Pressable
      // An explicit label: otherwise VoiceOver reads the icon's symbol name too
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={() => {
        Haptics.selectionAsync()
        onPress?.()
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        kind === 'plain' && { height: 44, paddingHorizontal: 0 },
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} color={fg} size={17} weight="medium" /> : null}
          <Text style={[type.headline, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors()
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, padding: space.xl, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }, style]}>{children}</View>
}

export function LargeTitle({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View style={styles.largeTitle}>
      <T style={type.display}>{children}</T>
      {trailing}
    </View>
  )
}

export function SectionLabel({ children }: { children: string }) {
  const c = useColors()
  return <T style={[type.footnote, { color: c.muted, marginTop: space.section, marginBottom: space.s, marginLeft: space.xs }]}>{children}</T>
}

export function Row({
  icon,
  title,
  value,
  onPress,
  trailing,
  destructive,
  last
}: {
  icon?: SFSymbol
  title: string
  value?: string
  onPress?: () => void
  trailing?: ReactNode
  destructive?: boolean
  last?: boolean
}) {
  const c = useColors()
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.raised : 'transparent' }]}>
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} color={destructive ? c.bad : c.secondary} />
        </View>
      ) : null}
      <View style={[styles.rowBody, !last && { borderBottomColor: c.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
        <T style={type.body} color={destructive ? c.bad : c.text}>
          {title}
        </T>
        <View style={styles.rowTrailing}>
          {value ? <T style={type.callout} color={c.secondary}>{value}</T> : null}
          {trailing}
          {onPress && !trailing ? <Icon name="chevron.right" size={13} color={c.muted} weight="semibold" /> : null}
        </View>
      </View>
    </Pressable>
  )
}

export function Group({ children }: { children: ReactNode }) {
  const c = useColors()
  return <View style={{ backgroundColor: c.surface, borderRadius: radius.card, overflow: 'hidden', borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }}>{children}</View>
}

// The signature: how many independent copies of a post exist. Survival is the
// product, so every post shows it.
export function HeldBy({ count, onImage }: { count: number; onImage?: boolean }) {
  const c = useColors()
  const fg = onImage ? 'rgba(255,255,255,0.86)' : c.secondary
  const dots = Math.min(5, Math.max(1, Math.ceil(Math.log2(count + 1))))
  return (
    <View style={styles.heldBy}>
      <View style={styles.dots}>
        {Array.from({ length: 5 }, (_, i) => (
          <View key={i} style={[styles.dot, { backgroundColor: i < dots ? c.accent : onImage ? 'rgba(255,255,255,0.28)' : c.line }]} />
        ))}
      </View>
      <Text style={[type.mono, { color: fg }]}>{count} {count === 1 ? 'copy' : 'copies'}</Text>
    </View>
  )
}

export function VerifiedMark({ ok, onImage }: { ok: boolean; onImage?: boolean }) {
  const c = useColors()
  const color = ok ? (onImage ? '#fff' : c.text) : c.bad
  return (
    <View style={styles.heldBy}>
      <Icon name={ok ? 'checkmark.seal.fill' : 'exclamationmark.triangle.fill'} size={14} color={ok ? c.good : c.bad} />
      <Text style={[type.footnote, { color, fontWeight: '500' }]}>{ok ? 'Verified' : 'Failed a check'}</Text>
    </View>
  )
}

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useColors()
  const o = useRef(new Animated.Value(0.5)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true })
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [o])
  return <Animated.View style={[{ backgroundColor: c.raised, borderRadius: 8, opacity: o }, style]} />
}

export function StateView({
  icon,
  title,
  body,
  action,
  onAction,
  tone = 'neutral'
}: {
  icon: SFSymbol
  title: string
  body?: string
  action?: string
  onAction?: () => void
  tone?: 'neutral' | 'bad'
}) {
  const c = useColors()
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: c.surface, borderColor: c.line }]}>
        <Icon name={icon} size={26} color={tone === 'bad' ? c.bad : c.secondary} />
      </View>
      <T style={[type.title, { textAlign: 'center' }]}>{title}</T>
      {body ? (
        <T style={[type.callout, { textAlign: 'center', maxWidth: 340 }]} color={c.secondary}>
          {body}
        </T>
      ) : null}
      {action ? <Button title={action} kind="secondary" onPress={onAction} style={{ marginTop: space.s, alignSelf: 'center', paddingHorizontal: 28 }} /> : null}
    </View>
  )
}

// The mark: a record (solid dot) inside the rings of the copies that hold it.
// Rings are broken, because copies come and go; the record stays.
export function Mark({ size = 28, color, ring }: { size?: number; color?: string; ring?: string }) {
  const c = useColors()
  const accent = color || c.accent
  const rc = ring || c.text
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx="32" cy="32" r="7" fill={accent} />
      <Path d="M32 15 A17 17 0 1 1 15.4 35.6" stroke={rc} strokeWidth="4" fill="none" strokeLinecap="round" />
      <Path d="M32 4 A28 28 0 0 1 59.6 27" stroke={rc} strokeWidth="4" fill="none" strokeLinecap="round" opacity={0.55} />
      <Path d="M54 47 A28 28 0 0 1 10 49" stroke={rc} strokeWidth="4" fill="none" strokeLinecap="round" opacity={0.55} />
    </Svg>
  )
}

export function Wordmark({ size = 22, color }: { size?: number; color?: string }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.4 }}>
      <Mark size={size * 1.25} ring={color} />
      <Text style={{ fontSize: size, fontWeight: '600', letterSpacing: -0.3, color: color || c.text }}>Testigo</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  button: {
    height: 52,
    borderRadius: radius.control + 4,
    paddingHorizontal: space.xxl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s
  },
  largeTitle: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: space.s,
    marginBottom: space.xl
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, minHeight: 48 },
  rowIcon: { width: 28, alignItems: 'flex-start' },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: space.l, minHeight: 48 },
  rowTrailing: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  heldBy: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  state: { alignItems: 'center', justifyContent: 'center', gap: space.m, paddingVertical: 64, paddingHorizontal: space.page },
  stateIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, marginBottom: space.xs }
})
