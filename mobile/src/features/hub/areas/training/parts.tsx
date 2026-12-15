/**
 * Small pieces the Training full view is built from: the uppercase lime
 * buttons of HubExpandPanels.tsx / HubRoutinesSection.tsx, the entrance of a
 * `.workout-focus-section`, and cover-image addresses.
 */
import type { LucideIcon } from "lucide-react-native"
import { useEffect, type ReactNode } from "react"
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"

import { API_URL } from "~/api/client"
import { px, rem, sp } from "~/theme"
import { Press } from "~/ui/Press"
import { useMotionReduced } from "~/ui/motion"

import { T } from "./Text"
import { accentButton, capsLabel, quietButton } from "./palette"

/** An uppercase, tracked button in the area's lime (`accent`) or a quiet outline (`quiet`). */
export function CapsButton({
  children,
  onPress,
  icon: Icon,
  tone = "accent",
  height = sp(10),
  textSize = px(10),
  tracking = 0.13,
  iconSize = sp(3.5),
  radius = rem(0.75),
  textColor,
  accessibilityLabel,
  disabled = false,
  style,
}: {
  children: ReactNode
  onPress: () => void
  icon?: LucideIcon
  tone?: "accent" | "quiet"
  height?: number
  textSize?: number
  /** Letter spacing in em. */
  tracking?: number
  iconSize?: number
  radius?: number
  /** Overrides the tone's text colour. */
  textColor?: string
  accessibilityLabel?: string
  /** Dimmed and inert (another start is in flight). */
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const recipe = tone === "accent" ? accentButton : quietButton
  const color = textColor ?? recipe.text
  return (
    <Press
      onPress={onPress}
      feedback="light"
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      // Shorter buttons still take a 44pt touch.
      hitSlop={Math.max(0, (44 - height) / 2)}
      style={[styles.button, { height, borderRadius: radius }, recipe.surface, style]}
    >
      {Icon && <Icon size={iconSize} color={color} strokeWidth={2} />}
      <T size={textSize} w="semibold" c={color} numberOfLines={1} style={capsLabel(textSize, tracking)}>
        {children}
      </T>
    </Press>
  )
}

/**
 * A block of the full view arriving: fades in while rising 12pt, once, when
 * it first mounts (the web's `workout-focus-section-in`, 0.9s).
 */
export function Enter({
  children,
  delay = 0,
  style,
}: {
  children: ReactNode
  delay?: number
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const t = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 900, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }))
  }, [delay, t])
  const animated = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: (1 - t.value) * 12 }, { scale: 0.992 + t.value * 0.008 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** A routine's cover image as an absolute address (uploads are stored as server paths). */
export function coverImageUri(raw: string | null | undefined): string | null {
  const url = raw?.trim()
  if (!url) return null
  if (/^(https?:|data:)/i.test(url)) return url
  if (!API_URL) return null
  return `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderWidth: 1,
    paddingHorizontal: sp(3.5),
  },
})
