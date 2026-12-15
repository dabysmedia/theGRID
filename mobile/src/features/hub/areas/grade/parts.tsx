/**
 * Small pieces the grade and crew areas share: the member avatar (the web's
 * `UserProfileAvatar` with `noPhotoStyle="color"`), the value-change nudge
 * (`.ui-value-change`), the calendar's training fill, and the feed motions the
 * crew cards use (`.feed-slide`, `.feed-lines`).
 */
import { Image } from "expo-image"
import { Palmtree } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type WithTimingConfig,
} from "react-native-reanimated"
import Svg, { Polygon } from "react-native-svg"

import { API_URL } from "~/api/client"
import { tw, VACATION, type TrainingTone } from "~/features/hub/areas/grade/palette"
import { useGrow, type Stagger } from "~/features/hub/feed/marks"
import { alpha, colors, motion, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/features/hub/areas/grade/Text"
import { useMotionReduced } from "~/ui/motion"

/* ── Avatar ─────────────────────────────────────────────────────────────── */

/** Avatar paths are stored relative to the web app's origin. */
function avatarUri(url: string | null): string | null {
  if (!url) return null
  if (!url.startsWith("/")) return url
  return API_URL ? `${API_URL}${url}` : null
}

/** A member's photo, or their initial on their own colour. `sm` is the web's 2rem avatar. */
export function MemberAvatar({
  member,
  size = sp(8),
}: {
  member: { name: string; avatarColor: string; avatarUrl: string | null }
  size?: number
}) {
  // A missing or broken stored file falls back to the initial instead of an empty circle.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const uri = avatarUri(member.avatarUrl)
  const hasPhoto = uri != null && failedUrl !== uri
  const shape = { width: size, height: size, borderRadius: size / 2 }
  if (hasPhoto) {
    return (
      // The amber ring sits two points out from the picture and takes no room of its own.
      <View style={[styles.photoRing, { borderRadius: size / 2 }]}>
        <Image
          source={{ uri }}
          style={shape}
          contentFit="cover"
          accessibilityIgnoresInvertColors
          onError={() => setFailedUrl(uri)}
        />
      </View>
    )
  }
  return (
    <View style={[styles.initial, shape, { backgroundColor: member.avatarColor }]}>
      <T size={rem(0.875)} w="semibold" c={colors.white} style={styles.initialText}>
        {member.name.charAt(0).toUpperCase()}
      </T>
    </View>
  )
}

/* ── Value change ───────────────────────────────────────────────────────── */

/** A number or letter that has just changed settles in: up three points, out of a dim. */
export function ValueChange({
  value,
  children,
  style,
}: {
  value: string | number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const settle = useSharedValue(1)
  useEffect(() => {
    if (reduced) return
    settle.value = 0
    settle.value = withTiming(1, { duration: motion.base, easing: Easing.bezier(0.22, 0.7, 0.18, 1) })
  }, [value, reduced, settle])
  const animated = useAnimatedStyle(() => ({
    opacity: 0.35 + settle.value * 0.65,
    transform: [{ translateY: (1 - settle.value) * 3 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/* ── Training fill ──────────────────────────────────────────────────────── */

/**
 * The background of a calendar cell or week tile. Two colours split the cell corner to
 * corner (the first above the diagonal); three make three bands along the same diagonal,
 * each a third of the cell.
 */
export function TrainingFill({ tone }: { tone: TrainingTone }) {
  if (typeof tone.fill === "string") {
    return <View style={[styles.fill, { backgroundColor: tone.fill }]} pointerEvents="none" />
  }
  const [a, b, c] = tone.fill
  return (
    <Svg width="100%" height="100%" style={styles.fill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
      {c == null ? (
        <>
          <Polygon points="0,0 1,0 0,1" fill={a} />
          <Polygon points="1,0 1,1 0,1" fill={b} />
        </>
      ) : (
        <>
          <Polygon points={`0,0 ${BAND},0 0,${BAND}`} fill={a} />
          <Polygon points={`${BAND},0 1,0 1,${1 - BAND} ${1 - BAND},1 0,1 0,${BAND}`} fill={b} />
          <Polygon points={`1,${1 - BAND} 1,1 ${1 - BAND},1`} fill={c} />
        </>
      )}
    </Svg>
  )
}

/** Where the three-way split's lines cross the edges: corner triangles of a third of the cell each. */
const BAND = Math.sqrt(2 / 3)

/* ── Feed motion ────────────────────────────────────────────────────────── */

type MarkProps = Stagger & { index?: number; children?: ReactNode; style?: StyleProp<ViewStyle> }

/** A card that rises 18pt into place as its area arrives. */
export function Slide({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - g.value) * 18 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** One line of a list that comes in from the side, one after the other (from the left unless `from="right"`). */
export function SlideLine({ index, step, span, children, style, from = "left" }: MarkProps & { from?: "left" | "right" }) {
  const g = useGrow(index, { step, span })
  const side = from === "right" ? 16 : -16
  const animated = useAnimatedStyle(() => ({ opacity: g.value, transform: [{ translateX: (1 - g.value) * side }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/* ── Entrance ───────────────────────────────────────────────────────────── */

/**
 * A one-time entrance on mount, 520ms on the motion curve: the web's
 * `animate-fade-up` (a 10pt rise) or `animate-scale-in` (from 97%), each also
 * fading in. `delay` is the web's `stagger-n` (45ms a step).
 */
export function Arrive({
  kind = "fadeUp",
  delay = 0,
  children,
  style,
}: {
  kind?: "fadeUp" | "scaleIn"
  delay?: number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    shown.value = reduced
      ? 1
      : withDelay(delay, withTiming(1, { duration: 520, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }))
  }, [reduced, delay, shown])
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform:
      kind === "scaleIn" ? [{ scale: 0.97 + shown.value * 0.03 }] : [{ translateY: (1 - shown.value) * 10 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/* ── Toggle chevron ─────────────────────────────────────────────────────── */

/** 0 → 1 as a toggle opens, for a chevron's turn: the web's `transition-transform duration-300`. */
export function useToggleTurn(open: boolean) {
  const reduced = useMotionReduced()
  return useDerivedValue(
    () => (reduced ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: 300, easing: twEase })),
    [open, reduced],
  )
}

/* ── Fade layer ─────────────────────────────────────────────────────────── */

/** CSS's `ease`, the curve the web's `transition-colors` falls back to. */
export const cssEase = Easing.bezier(0.25, 0.1, 0.25, 1)
/** Tailwind's default transition curve (`transition-colors`, `transition-opacity`). */
export const twEase = Easing.bezier(0.4, 0, 0.2, 1)

/**
 * A state colour that fades instead of flipping: a layer over the whole parent
 * carrying the "on" look (background, border, ring), shown while `on` is true.
 * The web gets the same from `transition-colors` / `transition-[border-color]`.
 * The parent needs a position of its own; give the layer the parent's radius.
 */
export function FadeLayer({
  on,
  duration = 150,
  easing = twEase,
  style,
}: {
  on: boolean
  duration?: number
  easing?: WithTimingConfig["easing"]
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    shown.value = reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration, easing })
  }, [on, reduced, duration, easing, shown])
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }))
  return <Animated.View pointerEvents="none" style={[styles.fill, style, animated]} />
}

/**
 * A face whose background and border colours glide to whatever they are given,
 * as CSS `transition: background-color, border-color` does. An absolute layer:
 * give it the parent's radius and border width (and an inset of -1 to sit on
 * the parent's own border).
 */
export function ColorLayer({
  bg,
  border = "transparent",
  duration = 150,
  easing = twEase,
  style,
}: {
  bg: string
  border?: string
  duration?: number
  easing?: WithTimingConfig["easing"]
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const animated = useAnimatedStyle(() => {
    const config = { duration: reduced ? 0 : duration, easing }
    return { backgroundColor: withTiming(bg, config), borderColor: withTiming(border, config) }
  })
  return <Animated.View pointerEvents="none" style={[styles.fill, style, animated]} />
}

/** A hairline that divides a card's parts. */
export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.rule, style]} />
}

const styles = StyleSheet.create({
  photoRing: { boxShadow: `0 0 0 2px ${colors.background}, 0 0 0 4px ${alpha(tw.amber400, 0.35)}` },
  initial: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  initialText: { letterSpacing: rem(0.875) * -0.025 },
  fill: { ...absoluteFill },
  rule: { height: 1, backgroundColor: white(0.07) },
  vacationMark: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(VACATION.fill, 0.32),
    borderWidth: 1,
    borderColor: alpha(VACATION.fill, 0.55),
  },
})

/* ── Vacation ───────────────────────────────────────────────────────────── */

/**
 * The little palm tree a vacation day wears where its grade badge would sit (calendar
 * cells, the crew's 7-day strip) and beside a member on vacation.
 */
export function VacationMark({ size = sp(3.5), radius = 4 }: { size?: number; radius?: number }) {
  return (
    <View
      style={[styles.vacationMark, { width: size, height: size, borderRadius: radius }]}
      accessible
      accessibilityLabel="On vacation"
    >
      <Palmtree size={size * 0.72} color={VACATION.soft} strokeWidth={2.25} />
    </View>
  )
}
