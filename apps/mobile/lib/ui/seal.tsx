// The verify seal: four arcs around the record, one per check. It is the one
// rich object in the app, so it gets the care: arcs draw in as each check
// completes, and a failed check stays visibly broken.
import Svg, { Circle, G, Path } from 'react-native-svg'
import { CheckResult } from '../mock'
import { useColors } from '../theme'

type ArcState = 'pending' | 'checking' | 'ok' | 'bad'

function arc(cx: number, cy: number, r: number, start: number, end: number) {
  const p = (a: number) => [cx + r * Math.cos(((a - 90) * Math.PI) / 180), cy + r * Math.sin(((a - 90) * Math.PI) / 180)]
  const [x1, y1] = p(start)
  const [x2, y2] = p(end)
  return `M ${x1} ${y1} A ${r} ${r} 0 ${end - start > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

export function Seal({ states, size = 220 }: { states: ArcState[]; size?: number }) {
  const c = useColors()
  const color = (s: ArcState) => (s === 'ok' ? c.good : s === 'bad' ? c.bad : s === 'checking' ? c.accent : c.line)
  const allOk = states.every((s) => s === 'ok')
  const anyBad = states.some((s) => s === 'bad')
  return (
    <Svg width={size} height={size} viewBox="0 0 220 220">
      {/* outer tick ring, like the edge of a stamp */}
      <G opacity={0.5}>
        {Array.from({ length: 72 }, (_, i) => {
          const a = (i * 5 * Math.PI) / 180
          const r1 = 104
          const r2 = i % 6 === 0 ? 98 : 101
          return (
            <Path
              key={i}
              d={`M ${110 + r1 * Math.sin(a)} ${110 - r1 * Math.cos(a)} L ${110 + r2 * Math.sin(a)} ${110 - r2 * Math.cos(a)}`}
              stroke={c.muted}
              strokeWidth={1}
            />
          )
        })}
      </G>
      {states.map((s, i) => {
        // One arc per check, however many there are
        const span = 360 / states.length
        return <Path key={i} d={arc(110, 110, 84, i * span + 6, (i + 1) * span - 6)} stroke={color(s)} strokeWidth={10} strokeLinecap="round" fill="none" />
      })}
      <Circle cx={110} cy={110} r={62} fill={c.surface} stroke={c.line} strokeWidth={1} />
      <Circle cx={110} cy={110} r={allOk ? 20 : 14} fill={anyBad ? c.bad : allOk ? c.accent : c.raised} />
    </Svg>
  )
}

export function SealMini({ checks, size = 48 }: { checks: CheckResult[]; size?: number }) {
  return <Seal size={size} states={checks.map((x) => (x.ok ? 'ok' : 'bad'))} />
}

export type { ArcState }
