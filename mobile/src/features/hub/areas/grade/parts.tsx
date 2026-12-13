/**
 * Small pieces the grade and crew areas share: the member avatar (the web's
 * `UserProfileAvatar` with `noPhotoStyle="color"`), the value-change nudge
 * (`.ui-value-change`), the calendar's training fill, and the feed motions the
 * crew cards use (`.feed-slide`, `.feed-lines`).
 */
import { Image } from "expo-image"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"
import Svg, { Polygon } from "react-native-svg"

import { API_URL } from "~/api/client"
import { tw, type TrainingTone } from "~/features/hub/areas/grade/palette"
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
 * The background of a calendar cell or week tile. Lift and cardio together
 * split the cell corner to corner: amber above the diagonal, teal below.
 */
export function TrainingFill({ tone }: { tone: TrainingTone }) {
  if (typeof tone.fill === "string") {
    return <View style={[styles.fill, { backgroundColor: tone.fill }]} pointerEvents="none" />
  }
  const [lift, cardio] = tone.fill
  return (
    <Svg width="100%" height="100%" style={styles.fill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
      <Polygon points="0,0 1,0 0,1" fill={lift} />
      <Polygon points="1,0 1,1 0,1" fill={cardio} />
    </Svg>
  )
}

/* ── Feed motion ────────────────────────────────────────────────────────── */

type MarkProps = Stagger & { index?: number; children?: ReactNode; style?: StyleProp<ViewStyle> }

/** A card that rises 18pt into place as its area arrives. */
export function Slide({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - g.value) * 18 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** One line of a list that comes in from the side, one after the other. */
export function SlideLine({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ opacity: g.value, transform: [{ translateX: (1 - g.value) * -16 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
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
})
