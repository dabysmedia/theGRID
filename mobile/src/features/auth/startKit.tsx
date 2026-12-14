/**
 * The start screen's pieces, in the hub's terms: the glass hero card with a colour wash, a HUD
 * eyebrow over a Geist title, the yellow notice, the error line, quiet text links and the pill at
 * the foot of the screen. The profile picker, the PIN and every account form are built from these,
 * inside StartFrame.
 */
import { ChevronRight, CircleAlert, Info, type LucideIcon } from "lucide-react-native"
import type { ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated from "react-native-reanimated"

import { heroCard } from "~/features/onboarding/parts"
import { colors, fg, mutedFg, px, radius, rem, sp, tint, ui, wash, white } from "~/theme"
import { enter, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** The card every step sits in: glass, with its colour washing in from the top left. */
export function StartCard({
  children,
  color = colors.primary,
  style,
}: {
  children: ReactNode
  /** The wash (a profile's colour on its PIN card); the ladder yellow otherwise. */
  color?: string
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Animated.View entering={enter.fadeUp} style={[heroCard(color), styles.card, style]}>
      {children}
    </Animated.View>
  )
}

/** A HUD eyebrow, the step's title and, under it, what to do. */
export function StartHeading({
  eyebrow,
  title,
  children,
  center = false,
}: {
  eyebrow?: string
  title: ReactNode
  children?: ReactNode
  center?: boolean
}) {
  const align = center ? styles.center : null
  return (
    <View style={styles.heading}>
      {eyebrow ? (
        <T v="hudLabel" style={align}>
          {eyebrow}
        </T>
      ) : null}
      <T v="areaTitle" size={rem(1.375)} style={[styles.title, align]} accessibilityRole="header">
        {title}
      </T>
      {children ? (
        <T v="sm" c={colors.mutedForeground} style={[styles.body, align]}>
          {children}
        </T>
      ) : null}
    </View>
  )
}

/** A line the server or the flow wants read first (a code was sent, which profile is being claimed). */
export function StartNotice({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={enter.fade} style={styles.notice}>
      <Info size={ui(16)} color={tint(colors.primary, 70)} strokeWidth={2} style={styles.noticeIcon} />
      <T v="sm" c={fg(0.92)} style={styles.noticeText}>
        {children}
      </T>
    </Animated.View>
  )
}

/** A refusal, in the server's own words. */
export function StartError({ message }: { message: string }) {
  if (!message) return null
  return (
    <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.error}>
      <CircleAlert size={ui(16)} color={colors.destructive} strokeWidth={2} style={styles.noticeIcon} />
      <T v="sm" w="medium" c={colors.destructive} style={styles.noticeText} accessibilityRole="alert">
        {message}
      </T>
    </Animated.View>
  )
}

/** Small print under a field (the password rule). */
export function StartHint({ children }: { children: ReactNode }) {
  return (
    <T size={px(12)} c={mutedFg(0.8)} style={styles.hint}>
      {children}
    </T>
  )
}

/** A quiet text action: "Forgot password?", "Send a new code". */
export function StartLink({
  label,
  onPress,
  icon: Icon,
  disabled = false,
  align = "center",
  tone = "muted",
}: {
  label: string
  onPress: () => void
  icon?: LucideIcon
  disabled?: boolean
  align?: "center" | "end"
  /** `accent`: in the ladder yellow, for the link a step leads with. */
  tone?: "muted" | "accent"
}) {
  const color = tone === "accent" ? tint(colors.primary, 72) : colors.mutedForeground
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      pressedOpacity={0.6}
      pressedScale={0.98}
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.link, align === "end" ? styles.linkEnd : null]}
    >
      {Icon ? <Icon size={ui(15)} color={color} strokeWidth={2.2} /> : null}
      <T v="sm" w="medium" c={color}>
        {label}
      </T>
    </Press>
  )
}

/**
 * A second way forward under the card ("Have a claim code?"): a glass row with the glyph in its
 * tinted tile, as a hub section header carries its own, and a chevron.
 */
export function StartOption({
  icon: Icon,
  title,
  detail,
  onPress,
  disabled = false,
}: {
  icon: LucideIcon
  title: string
  detail: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Animated.View entering={enter.fadeUp}>
      <Press onPress={onPress} disabled={disabled} accessibilityLabel={`${title} ${detail}`} style={styles.option}>
        <View style={styles.optionTile}>
          <Icon size={ui(17)} color={tint(colors.primary, 72)} strokeWidth={2} />
        </View>
        <View style={styles.optionText}>
          <T v="sm" w="semibold">
            {title}
          </T>
          <T size={px(12)} c={colors.mutedForeground}>
            {detail}
          </T>
        </View>
        <ChevronRight size={ui(18)} color={mutedFg(0.7)} strokeWidth={2} />
      </Press>
    </Animated.View>
  )
}

/** Links under a form, one per line. */
export function StartLinks({ children }: { children: ReactNode }) {
  return <View style={styles.links}>{children}</View>
}

/**
 * The pill at the foot of the screen: the way to the PIN picker while it lasts, and the way back
 * from it. `chip` labels it (LEGACY).
 */
export function StartFooterButton({
  label,
  onPress,
  icon: Icon,
  chip,
  accessibilityLabel,
  disabled = false,
}: {
  label: string
  onPress: () => void
  icon?: LucideIcon
  chip?: string
  accessibilityLabel?: string
  disabled?: boolean
}) {
  return (
    <Animated.View entering={enter.fade} style={styles.footer}>
      <Press
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel ?? label}
        style={styles.footerButton}
      >
        {Icon ? <Icon size={ui(16)} color={fg(0.8)} strokeWidth={2} /> : null}
        <T v="sm" w="medium" c={fg(0.86)}>
          {label}
        </T>
        {chip ? (
          <View style={styles.chip}>
            <T v="hudMicro" c={mutedFg(0.9)}>
              {chip}
            </T>
          </View>
        ) : null}
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  card: { padding: sp(5), gap: sp(4) },
  center: { textAlign: "center" },
  heading: { gap: sp(1) },
  title: { letterSpacing: rem(1.375) * -0.02, lineHeight: rem(1.75) },
  body: { lineHeight: rem(1.3) },
  notice: {
    flexDirection: "row",
    gap: sp(2.5),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: wash(colors.primary, 18),
    backgroundColor: wash(colors.primary, 7),
  },
  error: {
    flexDirection: "row",
    gap: sp(2.5),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: wash(colors.destructive, 22),
    backgroundColor: wash(colors.destructive, 8),
  },
  noticeIcon: { marginTop: rem(0.875) * 0.2 },
  noticeText: { flex: 1, minWidth: 0, lineHeight: rem(1.25) },
  hint: { marginTop: -sp(2) },
  link: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    alignSelf: "center",
    paddingHorizontal: sp(2),
  },
  linkEnd: { alignSelf: "flex-end", paddingHorizontal: 0 },
  links: { alignItems: "center", marginTop: -sp(1) },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    minHeight: sp(16),
    paddingHorizontal: sp(4),
    paddingVertical: sp(3),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    boxShadow: `inset 0 1px 0 ${white(0.05)}`,
  },
  optionTile: {
    width: sp(10),
    height: sp(10),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: wash(colors.primary, 22),
    backgroundColor: wash(colors.primary, 10),
  },
  optionText: { flex: 1, minWidth: 0, gap: 1 },
  footer: { alignItems: "center" },
  footerButton: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(4.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.035),
  },
  chip: {
    paddingHorizontal: sp(1.75),
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.12),
    backgroundColor: white(0.04),
  },
})
