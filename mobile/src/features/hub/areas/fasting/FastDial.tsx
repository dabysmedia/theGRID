/**
 * The fasting dial: one day around a ring, midnight at the top and noon at the
 * bottom, so every part of it sits where it falls on the clock. The fast fills
 * its share of the ring in burnt orange and the eating window the rest in a pale
 * tint of it: the ring is the plan (16:8 is two thirds and one third). What has
 * passed of the part under way is drawn in full; what is left of it, and the
 * part after, faintly. A notch marks the turn (the window opening, or closing)
 * and a dot the time now.
 *
 * The big dial leads the area's detail with the countdown in its middle; the
 * small one is the header's glyph. In the big one the part under way sweeps in
 * from its start as the area arrives (the feed's growth, like every chart in the hub).
 */
import { useId, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedProps } from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg"

import { DAY_MS, eatHoursFor, HOUR_MS, minutesOfDay, type FastingView } from "@/lib/fasting-cycle"

import { EAT_COLOR, FASTING_COLOR, FASTING_TONE } from "~/features/hub/areas/fasting/palette"
import { useGrow } from "~/features/hub/feed/marks"
import { alpha, mutedFg, px, white } from "~/theme"
import { T } from "~/ui/Text"

const AnimatedPath = Animated.createAnimatedComponent(Path)

type Span = { from: number; to: number }

/** Where an instant sits around the ring, in degrees clockwise from midnight at the top. */
function angleOf(ms: number): number {
  const date = new Date(ms)
  return ((minutesOfDay(ms) + date.getSeconds() / 60) / 1440) * 360
}

function point(c: number, r: number, degrees: number) {
  const radians = ((degrees - 90) * Math.PI) / 180
  return { x: c + r * Math.cos(radians), y: c + r * Math.sin(radians) }
}

/** The arc a span covers (a whole ring at most), and its length. */
function arc(c: number, r: number, span: Span): { d: string; length: number } | null {
  const sweep = Math.min(359.9, ((span.to - span.from) / DAY_MS) * 360)
  if (!(sweep > 0.05)) return null
  const start = angleOf(span.from)
  const a = point(c, r, start)
  const b = point(c, r, start + sweep)
  const large = sweep > 180 ? 1 : 0
  return {
    d: `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`,
    length: (r * sweep * Math.PI) / 180,
  }
}

/** The ring's parts for where things stand. */
function partsOf(view: FastingView, now: number) {
  const eatMs = eatHoursFor(view.plan.fastHours) * HOUR_MS
  const fastMs = view.plan.fastHours * HOUR_MS
  if (view.phase === "fasting") {
    const plannedEnd = Math.max(view.goalAt, now)
    return {
      fast: { from: view.startedAt, to: plannedEnd },
      fastDone: { from: view.startedAt, to: now },
      eat: view.pastGoal ? null : { from: view.goalAt, to: view.goalAt + eatMs },
      eatDone: null,
      turn: view.pastGoal ? null : view.goalAt,
    }
  }
  if (view.phase === "eating") {
    return {
      fast: { from: view.closesAt, to: view.closesAt + fastMs },
      fastDone: null,
      eat: { from: view.openedAt, to: view.closesAt },
      eatDone: { from: view.openedAt, to: now },
      turn: view.closesAt,
    }
  }
  // Not fasting: the plan as it would fall if a fast began now.
  return {
    fast: { from: now, to: now + fastMs },
    fastDone: null,
    eat: { from: now + fastMs, to: now + DAY_MS },
    eatDone: null,
    turn: now + fastMs,
  }
}

// Midnight and noon only: 6a and 6p sat against the countdown's digits.
const HOUR_LABELS = [
  { hour: 0, text: "12a" },
  { hour: 12, text: "12p" },
]

export function FastDial({
  view,
  now,
  size,
  stroke,
  mini = false,
  children,
}: {
  view: FastingView
  now: number
  size: number
  /** The ring's width. */
  stroke: number
  /** The header's glyph: no ticks, no labels. */
  mini?: boolean
  /** What sits in the middle (the countdown). */
  children?: ReactNode
}) {
  const gradientId = "fastDial" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const c = size / 2
  const r = c - stroke / 2 - (mini ? 1 : stroke * 0.6)
  const parts = partsOf(view, now)
  const fastArc = parts.fast ? arc(c, r, parts.fast) : null
  const fastDoneArc = parts.fastDone ? arc(c, r, parts.fastDone) : null
  const eatArc = parts.eat ? arc(c, r, parts.eat) : null
  const eatDoneArc = parts.eatDone ? arc(c, r, parts.eatDone) : null
  const nowAt = point(c, r, angleOf(now))
  const turnAngle = parts.turn != null ? angleOf(parts.turn) : null
  const tickOuter = r - stroke / 2 - stroke * 0.45
  const idle = view.phase === "idle"

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={FASTING_TONE.barFrom} />
            <Stop offset="0.55" stopColor={FASTING_COLOR} />
            <Stop offset="1" stopColor={FASTING_TONE.s400} />
          </LinearGradient>
        </Defs>

        {/* The day's track. */}
        <Circle cx={c} cy={c} r={r} stroke={white(0.06)} strokeWidth={stroke} fill="none" />

        {/* Hour ticks inside the ring, longer every six hours. */}
        {!mini &&
          Array.from({ length: 24 }, (_, hour) => {
            const major = hour % 6 === 0
            const a = point(c, tickOuter, hour * 15)
            const b = point(c, tickOuter - (major ? stroke * 0.7 : stroke * 0.35), hour * 15)
            return (
              <Line
                key={hour}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={white(major ? 0.22 : 0.1)}
                strokeWidth={major ? 1.25 : 1}
                strokeLinecap="round"
              />
            )
          })}

        {/* The plan: the fast and the window, faint. */}
        {eatArc && (
          <Path d={eatArc.d} stroke={alpha(EAT_COLOR, idle ? 0.16 : 0.22)} strokeWidth={stroke} fill="none" />
        )}
        {fastArc && (
          <Path d={fastArc.d} stroke={alpha(FASTING_COLOR, idle ? 0.2 : 0.26)} strokeWidth={stroke} fill="none" />
        )}

        {/* What has passed of the part under way, in full. */}
        {eatDoneArc &&
          (mini ? (
            <Path d={eatDoneArc.d} stroke={alpha(EAT_COLOR, 0.85)} strokeWidth={stroke} strokeLinecap="round" fill="none" />
          ) : (
            <SweepArc d={eatDoneArc.d} length={eatDoneArc.length} color={alpha(EAT_COLOR, 0.85)} stroke={stroke} />
          ))}
        {fastDoneArc &&
          (mini ? (
            <Path d={fastDoneArc.d} stroke={`url(#${gradientId})`} strokeWidth={stroke} strokeLinecap="round" fill="none" />
          ) : (
            <SweepArc d={fastDoneArc.d} length={fastDoneArc.length} color={`url(#${gradientId})`} stroke={stroke} />
          ))}

        {/* The turn: where the window opens, or closes. */}
        {turnAngle != null && !mini && (
          <TurnNotch c={c} r={r} stroke={stroke} angle={turnAngle} />
        )}

        {/* Now. */}
        {!idle && (
          <>
            <Circle cx={nowAt.x} cy={nowAt.y} r={stroke * (mini ? 0.75 : 0.95)} fill={alpha(FASTING_TONE.s300, 0.28)} />
            <Circle
              cx={nowAt.x}
              cy={nowAt.y}
              r={stroke * (mini ? 0.42 : 0.5)}
              fill={FASTING_TONE.s50}
              stroke={view.phase === "eating" ? EAT_COLOR : FASTING_COLOR}
              strokeWidth={mini ? 1 : 1.5}
            />
          </>
        )}
      </Svg>

      {!mini && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {HOUR_LABELS.map(({ hour, text }) => {
            const at = point(c, tickOuter - stroke * 1.75, hour * 15)
            return (
              <View key={hour} style={[styles.label, { left: at.x - LABEL_W / 2, top: at.y - LABEL_H / 2 }]}>
                <T size={px(8)} w="medium" c={mutedFg(0.55)} tabular>
                  {text}
                </T>
              </View>
            )
          })}
        </View>
      )}

      {children != null && (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.middle]}>
          {children}
        </View>
      )}
    </View>
  )
}

/** The part under way: sweeps in from its start as the area arrives. */
function SweepArc({ d, length, color, stroke }: { d: string; length: number; color: string; stroke: number }) {
  const g = useGrow()
  const total = Math.max(1, length)
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: total * (1 - g.value) }))
  return (
    <AnimatedPath
      d={d}
      stroke={color}
      strokeWidth={stroke}
      strokeLinecap="round"
      fill="none"
      strokeDasharray={[total, total]}
      animatedProps={animatedProps}
    />
  )
}

function TurnNotch({ c, r, stroke, angle }: { c: number; r: number; stroke: number; angle: number }) {
  const outer = point(c, r + stroke * 0.85, angle)
  const inner = point(c, r - stroke * 0.85, angle)
  return (
    <Line x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} stroke={white(0.7)} strokeWidth={1.5} strokeLinecap="round" />
  )
}

const LABEL_W = 28
const LABEL_H = 14

const styles = StyleSheet.create({
  label: { position: "absolute", width: LABEL_W, height: LABEL_H, alignItems: "center", justifyContent: "center" },
  middle: { alignItems: "center", justifyContent: "center" },
})
