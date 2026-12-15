/**
 * Small controls the three capture tools share: the web's `Button` in the
 * variants and sizes these tools use (components/ui/button.tsx), its search
 * `Input`, the quiet "back" pill (`pillLinkClass`) and the inset card recipe
 * (`surfaceCardClass`) from components/ui/styles.ts.
 */
import type { LucideIcon } from "lucide-react-native"
import { ChevronLeft, Search } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { ActivityIndicator, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native"

import { accents, alpha, colors, mutedFg, radius, rem, sp, ui, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/**
 * Inside the Log food dialog the web re-points `--primary` at the calories red
 * (`.food-log-surface`), so the photo estimator and the restaurant menus are
 * tinted red. The barcode scanner is portalled outside the dialog and keeps the
 * ladder yellow.
 */
export const FOOD_PRIMARY = accents.food

/** `surfaceCardClass`: rounded-xl border border-white/10 bg-white/[0.025]. */
export const surfaceCard: ViewStyle = {
  borderRadius: radius.xl,
  borderWidth: 1,
  borderColor: white(0.1),
  backgroundColor: white(0.025),
}

const SIZE = {
  // min-h-10 gap-1 rounded-lg px-3 text-xs, 0.75rem icons
  xs: { height: sp(10), gap: sp(1), pad: sp(3), round: radius.lg, text: rem(0.75), icon: sp(3) },
  // min-h-11 gap-1.5 rounded-lg px-3.5 text-[0.8rem], 0.875rem icons
  sm: { height: sp(11), gap: sp(1.5), pad: sp(3.5), round: radius.lg, text: rem(0.8), icon: sp(3.5) },
  // h-12 gap-2 rounded-xl text-sm, 1rem icons (the tools set `h-12` on the default size)
  lg: { height: sp(12), gap: sp(2), pad: sp(5), round: radius.xl, text: rem(0.875), icon: sp(4) },
} as const

/** The web `Button`: `glass` (tinted primary action), `outline` or `ghost`. */
export function CaptureButton({
  children,
  onPress,
  variant = "glass",
  size = "lg",
  color = colors.primary,
  textColor,
  semibold = false,
  icon: Icon,
  disabled = false,
  loading = false,
  accessibilityLabel,
  style,
}: {
  children: ReactNode
  onPress: () => void
  variant?: "glass" | "outline" | "ghost"
  size?: keyof typeof SIZE
  /** The primary colour in force where the button sits. */
  color?: string
  /** Overrides the variant's text colour (`text-muted-foreground`). */
  textColor?: string
  /** `font-semibold` instead of the button's medium weight. */
  semibold?: boolean
  icon?: LucideIcon
  disabled?: boolean
  loading?: boolean
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const s = SIZE[size]
  const text = textColor ?? (variant === "glass" ? color : colors.foreground)
  const surface: ViewStyle =
    variant === "glass"
      ? { backgroundColor: alpha(color, 0.1), borderColor: alpha(color, 0.25) }
      : variant === "outline"
        ? { backgroundColor: white(0.03), borderColor: white(0.15) }
        : { backgroundColor: "transparent", borderColor: "transparent" }
  return (
    <Press
      onPress={onPress}
      disabled={disabled || loading}
      feedback="light"
      pressedScale={0.97}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[styles.button, { minHeight: s.height, gap: s.gap, paddingHorizontal: s.pad, borderRadius: s.round }, surface, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={text} />
      ) : Icon ? (
        <Icon size={s.icon} color={text} strokeWidth={2} />
      ) : null}
      <T size={s.text} w={semibold ? "semibold" : "medium"} c={text} numberOfLines={1} style={{ lineHeight: s.text * 1.4 }}>
        {children}
      </T>
    </Press>
  )
}

/** The web's search `Input` (h-12, magnifier at the left). The dialog sets every input to 16px. */
export function SearchField({ style, ...input }: TextInputProps) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={styles.search}>
      <Search size={sp(4)} color={mutedFg(0.6)} strokeWidth={2} style={styles.searchIcon} />
      <TextInput
        accessibilityLabel={input.placeholder}
        placeholderTextColor={mutedFg(0.6)}
        selectionColor={FOOD_PRIMARY}
        keyboardAppearance="dark"
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        {...input}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.searchInput, focused ? styles.searchFocused : null, style]}
      />
    </View>
  )
}

/** `pillLinkClass`: the quiet "‹ All restaurants" link at the top of a sub-view. */
export function BackPill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.pill} hitSlop={6} pressedOpacity={0.6}>
      <ChevronLeft size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      <T size={rem(0.75)} w="semibold" c={colors.mutedForeground} style={{ lineHeight: rem(1) }}>
        {label}
      </T>
    </Press>
  )
}

/** `sectionDescriptionClass`: text-xs leading-relaxed text-muted-foreground. */
export function Description({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <T size={rem(0.75)} c={colors.mutedForeground} style={[{ lineHeight: rem(0.75) * 1.625 }, style]}>
      {children}
    </T>
  )
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  search: { height: sp(12), justifyContent: "center" },
  searchIcon: { position: "absolute", left: sp(3.5), zIndex: 1 },
  searchInput: {
    flex: 1,
    paddingLeft: sp(10),
    paddingRight: sp(3),
    paddingVertical: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    outlineWidth: 0,
  },
  // focus-visible:border-primary/50 focus-visible:bg-white/[0.05]
  searchFocused: { borderColor: alpha(FOOD_PRIMARY, 0.5), backgroundColor: white(0.05) },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    minHeight: sp(9),
    marginLeft: -sp(1.5),
    paddingHorizontal: sp(1.5),
    borderRadius: radius.lg,
  },
})
