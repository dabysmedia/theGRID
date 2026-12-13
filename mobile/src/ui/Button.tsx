import type { LucideIcon } from "lucide-react-native"
import type { ReactNode } from "react"
import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from "react-native"

import { colors, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/**
 * The app's button.
 * - `tinted` (default): a soft pill in an accent colour, the web app's primary CTA recipe.
 * - `solid`: filled with the accent, for the one committing action of a sheet (Save, Log).
 * - `outline`: a quiet secondary action (Cancel).
 * - `ghost`: text only.
 */
export function Button({
  children,
  onPress,
  variant = "tinted",
  color = colors.primary,
  icon: Icon,
  size = "md",
  loading = false,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  children: ReactNode
  onPress: () => void
  variant?: "tinted" | "solid" | "outline" | "ghost"
  /** Accent colour (an area's colour); defaults to the ladder yellow. */
  color?: string
  icon?: LucideIcon
  size?: "sm" | "md" | "lg"
  /** Shows a spinner and ignores presses (a save in flight). */
  loading?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const text =
    variant === "solid" ? "#0b0e12" : variant === "outline" || variant === "ghost" ? colors.foreground : tint(color, 62)
  const surface: ViewStyle =
    variant === "solid"
      ? { backgroundColor: color, borderColor: color }
      : variant === "outline"
        ? { backgroundColor: "transparent", borderColor: white(0.12) }
        : variant === "ghost"
          ? { backgroundColor: "transparent", borderColor: "transparent" }
          : { backgroundColor: wash(color, 13), borderColor: wash(color, 26) }
  const height = size === "sm" ? sp(9) : size === "lg" ? sp(12) : sp(11)
  return (
    <Press
      onPress={onPress}
      disabled={disabled || loading}
      feedback={variant === "solid" ? "medium" : "light"}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[styles.button, { minHeight: height }, surface, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={text} />
      ) : (
        Icon && <Icon size={sp(4)} color={text} strokeWidth={2.2} />
      )}
      <T size={size === "sm" ? px(12) : px(13)} w="semibold" c={text}>
        {children}
      </T>
    </Press>
  )
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(4),
    borderRadius: radius.xl,
    borderWidth: 1,
  },
})
