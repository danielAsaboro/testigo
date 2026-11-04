// Testigo's tokens. Night-first: the app is opened in the dark, quickly, by
// people who don't want a bright screen. Neutrals are ink; the one accent is
// sodium-lamp amber, the colour of a street at night and of an evidence tag.
import { useColorScheme } from 'react-native'

const ink = {
  bg: '#0D0E10',
  surface: '#16181B',
  raised: '#1E2125',
  line: 'rgba(242,241,238,0.08)',
  text: '#F2F1EE',
  secondary: '#A6A6A1',
  muted: '#6F706C',
  accent: '#E9A23B',
  accentInk: '#E9A23B',
  onAccent: '#1A1206',
  good: '#6CC08F',
  bad: '#E8705F',
  scrim: 'rgba(13,14,16,0.72)'
}

const paper = {
  bg: '#F5F4F0',
  surface: '#FFFFFF',
  raised: '#ECEAE4',
  line: 'rgba(21,22,23,0.08)',
  text: '#151617',
  secondary: '#5A5B58',
  muted: '#8C8C87',
  accent: '#E9A23B',
  accentInk: '#9A5D0B',
  onAccent: '#1A1206',
  good: '#2E8A57',
  bad: '#C2412F',
  scrim: 'rgba(245,244,240,0.8)'
}

export type Colors = typeof ink

export function useColors(): Colors {
  return useColorScheme() === 'light' ? paper : ink
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, page: 24, section: 32 }
export const radius = { control: 12, card: 20, sheet: 28, pill: 999 }

export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '600' as const, letterSpacing: -0.4 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const, letterSpacing: -0.2 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' as const },
  callout: { fontSize: 15, lineHeight: 20, fontWeight: '400' as const },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  mono: { fontSize: 13, lineHeight: 18, fontFamily: 'Menlo', fontVariant: ['tabular-nums' as const] }
}

export const ease = { duration: 220, enter: 320 }
