/**
 * The raised glass pill: the one thing on a flat surface meant to be pressed. It's the thegridfit.com
 * invite button's recipe (vault How-It-Works/DESIGN.md, "Invite form and glass buttons"): a bright
 * upper rim, a faint reflection along the bottom, light pooled at the top left and a soft shadow
 * under it, so it sits up off flat glass (the bell's tray) instead of being drawn on it.
 */
import type { LucideIcon } from "lucide-react-native"
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native"

import { alpha, px, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** The site's lime glass: rim, sheen and tint. */
const LIME_RIM = "#e9f483"
const LIME_SHEEN = "#fbffce"
const LIME_TINT = "#efff79"
const LIME_FOOT = "#dce95c"
const LIME_BASE = "#a4b620"
/** Its label: lime, a little lighter than the rim. */
export const GLASS_LIME_INK = "#f5ffa5"

/** The raised edge and reflection, for any pill-shaped control. */
export function raisedGlass(): ViewStyle {
  return {
    backgroundColor: alpha(LIME_BASE, 0.1),
    backgroundImage: [
      `radial-gradient(80% 150% at 18% 0%, ${alpha(LIME_SHEEN, 0.24)} 0%, ${alpha(LIME_SHEEN, 0)} 55%)`,
      `linear-gradient(165deg, ${alpha(LIME_TINT, 0.13)} 0%, ${alpha(LIME_TINT, 0)} 51%, ${alpha(LIME_FOOT, 0.08)} 100%)`,
    ].join(", "),
    borderWidth: 1,
    borderColor: alpha(LIME_RIM, 0.28),
    boxShadow: [
      `inset 0 1px 0 ${alpha("#ffffdf", 0.42)}`,
      `inset 0 -1px 1px ${alpha("#f7ff92", 0.16)}`,
      `inset 1px 0 5px ${white(0.07)}`,
      `0 6px 16px rgba(0, 0, 0, 0.36)`,
    ].join(", "),
  }
}

export function GlassButton({
  label,
  icon: Icon,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  label: string
  icon?: LucideIcon
  onPress: () => void
  disabled?: boolean
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback={false}
      pressedScale={0.94}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.pill, raisedGlass(), disabled && styles.disabled, style]}
    >
      {Icon ? <Icon size={sp(3.5)} color={GLASS_LIME_INK} strokeWidth={2.4} /> : null}
      <T size={px(12.5)} w="semibold" c={GLASS_LIME_INK}>
        {label}
      </T>
    </Press>
  )
}

const styles = StyleSheet.create({
  pill: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.25),
    paddingHorizontal: sp(3.25),
    borderRadius: 9999,
  },
  disabled: { opacity: 0.55 },
})
