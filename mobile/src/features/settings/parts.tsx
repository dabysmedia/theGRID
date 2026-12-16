/**
 * What every Settings block is built from: the section card (a `glass-panel` nested in the
 * hub card on the web), `SectionHeading` + `IconChip` (src/components/hub/SectionHeading.tsx,
 * src/components/ui/icon-chip.tsx), the `.hud-divider`, the square source icon the connections
 * and alerts lead with, status notes, the switch and a number stepper.
 */
import { LinearGradient } from "expo-linear-gradient"
import type { LucideIcon } from "lucide-react-native"
import { Minus, Plus } from "lucide-react-native"
import { useEffect, type ReactNode } from "react"
import { Alert, Platform, StyleSheet, Switch, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

import { panel } from "~/features/hub/glass"
import { ENTER_SPAN, cascadeRow, useCascade } from "~/features/profile/cascade"
import { TintSwap, ValueChange, useToneStyle } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { lateBy, useArrivedAt, useDeferLag } from "~/ui/Defer"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** Tailwind colours the web's settings use that the theme has no token for. */
export const tones = {
  /** `amber-200`: text on an amber chip or banner. */
  amberText: "#fde68a",
  /** `amber-500`: the "not configured" warnings and the vacation banner. */
  amberStrong: "#f59e0b",
  /** `emerald-500`: a sync that worked. */
  emerald: "#10b981",
  /** `red-400`: Garmin's error line. */
  red: "#f87171",
} as const

/** `leading-relaxed` / `leading-snug` for a text size. */
export const relaxed = (size: number) => Math.round(size * 1.625 * 100) / 100
export const snug = (size: number) => Math.round(size * 1.375 * 100) / 100

/* ── Section card ───────────────────────────────────────────────────────── */

/**
 * One settings section: a quiet hairline card that fades up as the screen opens
 * (`animate-fade-up stagger-n`). `still` skips the motion (Reduce motion).
 *
 * Inside a view's timeline (Settings in the hub, see features/profile/cascade)
 * it plays nothing on mount: it takes its row's slice of the timeline and drops
 * in from above with the rest of the sweep each time Settings comes in (and
 * leaves the same way), `index` 1 first.
 */
export function SectionCard({ index, still = false, children }: { index: number; still?: boolean; children: ReactNode }) {
  const reveal = useCascade()?.reveal ?? null
  const start = cascadeRow(index - 1)
  // Built late (a Defer) or ahead (out of sight), it keeps its place in the cascade timed from the screen's arrival.
  const lag = useDeferLag()
  const arrivedAt = useArrivedAt()
  const shown = useSharedValue(still || reveal ? 1 : 0)
  useEffect(() => {
    if (reveal) return
    if (still) {
      shown.value = 1
      return
    }
    // Built ahead: it waits for the screen to be shown.
    if (arrivedAt === null) return
    const delay = Math.max(0, index * 45 - lateBy(arrivedAt, lag))
    shown.value = withDelay(delay, withTiming(1, { duration: 520, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }))
  }, [index, shown, still, lag, arrivedAt, reveal])
  const animated = useAnimatedStyle(() => {
    if (reveal) {
      // Its slice of the timeline, eased out (as `Enter` takes its own).
      const x = Math.min(1, Math.max(0, (reveal.value - start) / ROW_SPAN))
      const p = 1 - (1 - x) * (1 - x) * (1 - x)
      return { opacity: p, transform: [{ translateY: -ROW_DROP * (1 - p) }] }
    }
    return { opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 10 }] }
  })
  return <Animated.View style={[styles.card, animated]}>{children}</Animated.View>
}

/** How far a section drops in from on the timeline: as far as it rises without one, as a row of the profile's content does. */
const ROW_DROP = 10
const ROW_SPAN = ENTER_SPAN

/** The yellow hairline that fades out at both ends (`.hud-divider`). */
export function HudDivider() {
  return (
    <LinearGradient
      colors={[alpha(colors.primary, 0), wash(colors.primary, 15), wash(colors.primary, 15), alpha(colors.primary, 0)]}
      locations={[0, 0.2, 0.8, 1]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={styles.hudDivider}
    />
  )
}

/** `border-t border-white/10`: the rule between two blocks of one section. */
export function Hairline({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.hairline, style]} />
}

/* ── Headings ───────────────────────────────────────────────────────────── */

export type ChipTone = "primary" | "amber" | "neutral"

const CHIP_TONE: Record<ChipTone, { border: string; fill: string; icon: string }> = {
  primary: { border: wash(colors.primary, 20), fill: wash(colors.primary, 10), icon: colors.primary },
  amber: { border: wash(colors.amber, 20), fill: wash(colors.amber, 10), icon: tones.amberText },
  neutral: { border: white(0.1), fill: white(0.05), icon: colors.mutedForeground },
}

/** Icon in a tinted circle: the marker that leads every section heading. A change of tone fades (`transition-colors duration-200`). */
export function IconChip({
  icon: Icon,
  tone = "primary",
  size = "md",
  style,
}: {
  icon: LucideIcon
  tone?: ChipTone
  size?: "sm" | "md"
  style?: StyleProp<ViewStyle>
}) {
  const box = size === "sm" ? sp(8) : sp(10)
  // A chosen option card turns its chip from neutral to primary; amber chips never change.
  const base = tone === "amber" ? "amber" : "neutral"
  const on = tone === "primary"
  const surface = useToneStyle(
    on,
    { borderColor: CHIP_TONE[base].border, backgroundColor: CHIP_TONE[base].fill },
    { borderColor: CHIP_TONE.primary.border, backgroundColor: CHIP_TONE.primary.fill },
    200,
  )
  return (
    <Animated.View style={[styles.chip, { width: box, height: box }, surface, style]}>
      <TintSwap
        on={on}
        duration={200}
        style={styles.chipIcon}
        render={(active) => (
          <Icon size={size === "sm" ? sp(3.5) : sp(4)} color={CHIP_TONE[active ? "primary" : base].icon} strokeWidth={2} />
        )}
      />
    </Animated.View>
  )
}

/** Tinted icon chip + sentence-case title + muted description. */
export function SectionHeading({
  icon,
  title,
  description,
  tone = "primary",
}: {
  icon: LucideIcon
  title: string
  description?: string
  tone?: ChipTone
}) {
  return (
    <View style={styles.heading}>
      <IconChip icon={icon} tone={tone} />
      <View style={styles.headingText}>
        <T v="base" w="semibold" accessibilityRole="header" style={{ lineHeight: snug(rem(1)) }}>
          {title}
        </T>
        {description ? (
          <T v="xs" c={colors.mutedForeground} style={styles.headingDescription}>
            {description}
          </T>
        ) : null}
      </View>
    </View>
  )
}

/** The square icon a connection or the push block leads with (`h-9 w-9 rounded-lg border-border/30 bg-muted/15`). */
export function SourceIcon({ icon: Icon, small = false }: { icon: LucideIcon; small?: boolean }) {
  const box = small ? sp(7) : sp(9)
  return (
    <View style={[styles.sourceIcon, { width: box, height: box, borderRadius: small ? radius.md : radius.lg }]}>
      <Icon size={small ? sp(3.5) : sp(4)} color={mutedFg(small ? 0.8 : 0.7)} strokeWidth={2} />
    </View>
  )
}

/** A block inside a section: source icon, `h3` title (with an optional badge) and its paragraph. */
export function BlockHeading({
  icon,
  title,
  badge,
  children,
}: {
  icon: LucideIcon
  title: string
  badge?: string | null
  /** The description paragraph. */
  children: ReactNode
}) {
  return (
    <View style={styles.block}>
      <View style={styles.blockIcon}>
        <SourceIcon icon={icon} />
      </View>
      <View style={styles.blockText}>
        <View style={styles.blockTitleRow}>
          <BlockTitle>{title}</BlockTitle>
          {badge ? (
            <View style={styles.badge}>
              <T size={px(10)} w="medium" c={colors.mutedForeground} style={styles.badgeText}>
                {badge}
              </T>
            </View>
          ) : null}
        </View>
        <Small c={mutedFg(0.8)} leading="relaxed">
          {children}
        </Small>
      </View>
    </View>
  )
}

/** `text-sm font-semibold tracking-wide`: the title of a block inside a section. */
export function BlockTitle({ children }: { children: ReactNode }) {
  return (
    <T v="sm" w="semibold" accessibilityRole="header" style={styles.blockTitle}>
      {children}
    </T>
  )
}

/** `text-[11px]`: the size nearly all of the settings' small print is set in. */
export function Small({
  children,
  c = colors.mutedForeground,
  leading,
  role,
  style,
}: {
  children: ReactNode
  c?: string
  leading?: "relaxed" | "snug"
  role?: "alert"
  style?: StyleProp<TextStyle>
}) {
  const size = px(11)
  return (
    <T
      size={size}
      c={c}
      accessibilityRole={role}
      accessibilityLiveRegion={role === "alert" ? "assertive" : undefined}
      style={[leading ? { lineHeight: leading === "relaxed" ? relaxed(size) : snug(size) } : null, style]}
    >
      {children}
    </T>
  )
}

export type NoteKind = "ok" | "err" | "muted" | "primary" | "warn"

const NOTE_COLOR: Record<NoteKind, string> = {
  ok: alpha(tones.emerald, 0.9),
  err: alpha(colors.destructive, 0.9),
  muted: mutedFg(0.9),
  primary: alpha(colors.primary, 0.9),
  warn: alpha(tones.amberStrong, 0.9),
}

/** The line a block reports its last action or state on. */
export function Note({ kind, children }: { kind: NoteKind; children: ReactNode }) {
  return (
    <Small c={NOTE_COLOR[kind]} leading={kind === "warn" ? "relaxed" : "snug"} role={kind === "err" ? "alert" : undefined}>
      {children}
    </Small>
  )
}

/** `text-xs font-medium text-muted-foreground`: the label over a field. */
export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <T v="xs" w="medium" c={colors.mutedForeground}>
      {children}
    </T>
  )
}

/* ── Controls ───────────────────────────────────────────────────────────── */

const WEB_THUMB: object = { activeThumbColor: colors.primary }

/** The system switch in the app's yellow (the web's `Switch`). */
export function Toggle({
  value,
  onValueChange,
  disabled = false,
  label,
}: {
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
  /** What the switch turns on, for VoiceOver. */
  label: string
}) {
  return (
    <Switch
      value={value}
      onValueChange={(next) => {
        haptic("select")
        onValueChange(next)
      }}
      disabled={disabled}
      accessibilityLabel={label}
      trackColor={{ false: white(0.1), true: alpha(colors.primary, 0.4) }}
      thumbColor={value ? colors.primary : fg(0.85)}
      ios_backgroundColor={white(0.1)}
      // The browser build colours the "on" thumb with a prop of its own.
      {...(Platform.OS === "web" ? WEB_THUMB : null)}
      style={disabled ? styles.switchDisabled : null}
    />
  )
}

/** A whole number between `min` and `max`, one tap at a time (the web's number input). */
export function Stepper({
  value,
  min,
  max,
  onChange,
  disabled = false,
  label,
}: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
  label: string
}) {
  const step = (by: number) => onChange(Math.max(min, Math.min(max, value + by)))
  return (
    <View
      style={styles.stepper}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      <Press
        onPress={() => step(-1)}
        disabled={disabled || value <= min}
        accessibilityLabel={`Fewer ${label.toLowerCase()}`}
        style={styles.stepButton}
        hitSlop={4}
      >
        <Minus size={sp(4)} color={colors.foreground} strokeWidth={2.2} />
      </Press>
      <ValueChange value={value} style={styles.stepValue}>
        <T v="base" w="medium" tabular style={styles.stepText}>
          {value}
        </T>
      </ValueChange>
      <Press
        onPress={() => step(1)}
        disabled={disabled || value >= max}
        accessibilityLabel={`More ${label.toLowerCase()}`}
        style={styles.stepButton}
        hitSlop={4}
      >
        <Plus size={sp(4)} color={colors.foreground} strokeWidth={2.2} />
      </Press>
    </View>
  )
}

/**
 * Ask before something that cannot be undone from here (disconnect, replace or revoke a key).
 * The system alert on a phone; the browser build has no `Alert`, so it uses the page's confirm.
 */
export function confirmAction({
  title,
  message,
  confirmLabel,
  destructive = true,
}: {
  title: string
  message?: string
  confirmLabel: string
  destructive?: boolean
}): Promise<boolean> {
  if (Platform.OS === "web") {
    const ask = (globalThis as { confirm?: (text: string) => boolean }).confirm
    return Promise.resolve(ask ? ask(message ? `${title}\n\n${message}` : title) : true)
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}

const styles = StyleSheet.create({
  card: {
    ...panel,
    overflow: "hidden",
    paddingHorizontal: sp(4),
    paddingBottom: 4,
    borderRadius: radius["2xl"],
  },
  hudDivider: { height: 1, alignSelf: "stretch" },
  hairline: { height: 1, alignSelf: "stretch", backgroundColor: white(0.1) },
  chip: { borderRadius: radius.full, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  chipIcon: { flex: 1, alignItems: "center", justifyContent: "center" },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  headingText: { flex: 1, minWidth: 0, alignSelf: "center" },
  headingDescription: { marginTop: sp(0.5), lineHeight: relaxed(rem(0.75)) },
  sourceIcon: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.024),
    backgroundColor: alpha(colors.muted, 0.15),
  },
  block: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  blockIcon: { marginTop: sp(0.5) },
  blockText: { flex: 1, minWidth: 0, gap: sp(1) },
  blockTitleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2) },
  blockTitle: { letterSpacing: rem(0.875) * 0.025 },
  badge: {
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.032),
    backgroundColor: alpha(colors.muted, 0.2),
  },
  badgeText: { textTransform: "uppercase", letterSpacing: px(10) * 0.12 },
  switchDisabled: { opacity: 0.55 },
  stepper: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  stepButton: { width: sp(11), minHeight: sp(10), alignItems: "center", justifyContent: "center" },
  stepValue: { flex: 1 },
  stepText: { textAlign: "center" },
})
