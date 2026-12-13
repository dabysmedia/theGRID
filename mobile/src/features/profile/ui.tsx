/**
 * The web app's UI kit as the Profile and Habits panels use it: the nested
 * glass section card, section heading with its icon chip, disclosure, option
 * card, stat tile, switch, the tab bar with its sliding thumb, buttons and the
 * bare input. Ports of src/components/ui/* (styles.ts, button, input, segmented,
 * disclosure, option-card, stat-tile, switch, icon-chip), hub/SectionHeading.tsx
 * and the `.glass-panel` / `.hud-divider` / `.animate-fade-up` classes.
 */
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown, type LucideIcon } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import {
  ActivityIndicator,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"

import { alpha, colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

/** The web's `--motion-ease`. */
export const EASE = Easing.bezier(0.22, 0.7, 0.18, 1)
/** `--motion-base`: thumbs, chevrons, radio dots. */
export const MOTION_BASE = 280
/** Accordion open / close (`DISCLOSURE_MOTION_MS`). */
const DISCLOSURE_MS = 340

/** Tailwind's `leading-*` for a font size. */
export const leading = {
  none: (size: number) => size,
  tight: (size: number) => Math.round(size * 125) / 100,
  snug: (size: number) => Math.round(size * 137.5) / 100,
  relaxed: (size: number) => Math.round(size * 162.5) / 100,
}

/** Tailwind sizes the panels use. */
export const text = {
  xs: rem(0.75),
  sm: rem(0.875),
  base: rem(1),
  lg: rem(1.125),
  xl: rem(1.25),
  "2xl": rem(1.5),
  "3xl": rem(1.875),
}

/**
 * Settles in once when it mounts: a fade with a short rise (`.animate-fade-up`
 * is 10pt over 520ms; `.ui-view-enter`, the tab swap, 6pt over 280ms).
 */
export function Enter({
  children,
  delay = 0,
  distance = 10,
  duration = 520,
  style,
}: {
  children: ReactNode
  delay?: number
  distance?: number
  duration?: number
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const p = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    p.value = reduced ? 1 : withDelay(delay, withTiming(1, { duration, easing: EASE }))
  }, [p, reduced, delay, duration])
  const animated = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * distance }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * A section card (`.glass-panel` as it looks inside the hub card: a hairline
 * and a faint fill). `accent` adds the category wash that falls in from the
 * bottom right (`.glass-panel-accent`).
 */
export function Panel({
  children,
  accent,
  style,
  accessibilityLabel,
}: {
  children: ReactNode
  accent?: string
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  return (
    <View style={[styles.panel, style]} accessibilityLabel={accessibilityLabel}>
      {accent ? (
        <LinearGradient
          pointerEvents="none"
          colors={[wash(accent, 0), wash(accent, 0), wash(accent, 8)]}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fill}
        />
      ) : null}
      {children}
    </View>
  )
}

/** The fading ladder-yellow hairline between a heading and its content (`.hud-divider`). */
export function HudDivider({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[alpha(colors.primary, 0), alpha(colors.primary, 0.15), alpha(colors.primary, 0.15), alpha(colors.primary, 0)]}
      locations={[0, 0.2, 0.8, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[styles.divider, style]}
    />
  )
}

type Tone = "primary" | "neutral"

/** Icon in a tinted circle: the marker that leads every section heading. */
export function IconChip({ icon: Icon, tone = "primary", size = "md" }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" }) {
  const edge = size === "sm" ? sp(8) : sp(10)
  return (
    <View
      style={[
        styles.chip,
        { width: edge, height: edge },
        tone === "primary"
          ? { borderColor: alpha(colors.primary, 0.2), backgroundColor: alpha(colors.primary, 0.1) }
          : { borderColor: white(0.1), backgroundColor: white(0.05) },
      ]}
    >
      <Icon
        size={size === "sm" ? sp(3.5) : sp(4)}
        color={tone === "primary" ? colors.primary : colors.mutedForeground}
        strokeWidth={2}
      />
    </View>
  )
}

/** Section title: sentence case, the way the Community tab sets them. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <T size={text.base} w="semibold" style={{ lineHeight: leading.snug(text.base) }} accessibilityRole="header">
      {children}
    </T>
  )
}

/** Supporting line under a section title. */
export function SectionDescription({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <T size={text.xs} c={colors.mutedForeground} style={{ lineHeight: leading.relaxed(text.xs) }}>
        {children}
      </T>
    </View>
  )
}

/** Icon chip, title and description, with an optional control at the right. */
export function SectionHeading({
  icon,
  title,
  description,
  trailing,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  trailing?: ReactNode
}) {
  return (
    <View style={styles.heading}>
      <IconChip icon={icon} />
      <View style={styles.headingText}>
        <SectionTitle>{title}</SectionTitle>
        {description ? <SectionDescription style={styles.headingDescription}>{description}</SectionDescription> : null}
      </View>
      {trailing}
    </View>
  )
}

/** The heading of a settings block inside a disclosure ("Training split"). */
export function BlockHeading({ title, description }: { title: string; description: string }) {
  return (
    <View>
      <T size={text.sm} w="semibold" style={styles.blockTitle} accessibilityRole="header">
        {title}
      </T>
      <T size={px(11)} c={mutedFg(0.8)} style={[styles.blockDescription, { lineHeight: leading.relaxed(px(11)) }]}>
        {description}
      </T>
    </View>
  )
}

/**
 * A collapsible section card. The content stays mounted while shut, so forms
 * keep their state and data.
 */
export function Disclosure({
  title,
  description,
  icon,
  children,
  defaultOpen = false,
}: {
  title: string
  description?: string
  icon: LucideIcon
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const turn = useDerivedValue(() => withTiming(open ? 1 : 0, { duration: MOTION_BASE, easing: EASE }), [open])
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Panel>
      <Press
        onPress={() => setOpen(!open)}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={description ? `${title}. ${description}` : title}
        pressedScale={0.985}
        style={styles.disclosureHeader}
      >
        <IconChip icon={icon} />
        <View style={styles.disclosureText}>
          <SectionTitle>{title}</SectionTitle>
          {description ? <SectionDescription style={styles.headingDescription}>{description}</SectionDescription> : null}
        </View>
        <Animated.View style={chevron}>
          <ChevronDown size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
        </Animated.View>
      </Press>
      <Collapse open={open} duration={DISCLOSURE_MS}>
        <View style={styles.disclosureBody}>
          <HudDivider />
          {children}
        </View>
      </Collapse>
    </Panel>
  )
}

/** One choice in a radio group, drawn as a tappable card: icon chip, radio dot, title, description. */
export function OptionCard({
  selected,
  icon,
  title,
  description,
  disabled,
  onPress,
  children,
  style,
}: {
  selected: boolean
  icon: LucideIcon
  title: string
  description?: string
  disabled?: boolean
  onPress: () => void
  /** Extra detail under the description (bullet points). */
  children?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const dot = useDerivedValue(() => withTiming(selected ? 1 : 0, { duration: MOTION_BASE, easing: EASE }), [selected])
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: dot.value }] }))
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      pressedScale={0.985}
      style={[styles.card, styles.option, selected ? styles.cardSelected : null, style]}
    >
      <View style={styles.optionTop}>
        <IconChip icon={icon} size="sm" tone={selected ? "primary" : "neutral"} />
        <View style={[styles.radio, { borderColor: selected ? colors.primary : mutedFg(0.35) }]}>
          <Animated.View style={[styles.radioDot, dotStyle]} />
        </View>
      </View>
      <T size={text.sm} w="semibold" style={styles.optionTitle}>
        {title}
      </T>
      {description ? (
        <T size={text.xs} c={colors.mutedForeground} style={[styles.optionDescription, { lineHeight: leading.relaxed(text.xs) }]}>
          {description}
        </T>
      ) : null}
      {children}
    </Press>
  )
}

/** Read-only label over value. */
export function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statTile} accessible accessibilityLabel={`${label}: ${value}`}>
      <T v="hudMicro">{label}</T>
      <T size={text.xl} w="bold" tabular style={styles.statValue}>
        {value}
      </T>
    </View>
  )
}

/** On / off toggle: the track with its sliding thumb, in a 44pt target. */
export function Switch({
  checked,
  onChange,
  disabled,
  accessibilityLabel,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  accessibilityLabel: string
}) {
  const on = useDerivedValue(() => withTiming(checked ? 1 : 0, { duration: MOTION_BASE, easing: EASE }), [checked])
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: on.value * sp(5) }] }))
  return (
    <Press
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityLabel}
      pressedScale={1}
      hitSlop={8}
      style={[
        styles.track,
        checked
          ? { borderColor: alpha(colors.primary, 0.45), backgroundColor: alpha(colors.primary, 0.25) }
          : { borderColor: white(0.15), backgroundColor: white(0.06) },
      ]}
    >
      <Animated.View
        style={[styles.thumb, { backgroundColor: checked ? colors.primary : alpha(colors.foreground, 0.85) }, thumb]}
      />
    </Press>
  )
}

export type TabOption<V extends string> = { value: V; label: string; icon: LucideIcon }

/**
 * The view switcher (the web's boxed, stretched `Segmented`, size lg): equal
 * tabs in a hairline tray, with one tinted thumb that slides under the
 * selected one.
 */
export function Tabs<V extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: V
  onChange: (value: V) => void
  options: readonly TabOption<V>[]
  /** Accessible name of the group. */
  label: string
}) {
  const [width, setWidth] = useState(0)
  const index = Math.max(0, options.findIndex((option) => option.value === value))
  // The tray has 2pt of padding per side (plus its 1pt border) and 2pt between tabs.
  const cell = Math.max(0, (width - 2 - TAB_PAD * 2 - (options.length - 1) * TAB_GAP) / options.length)
  const x = useDerivedValue(
    () => withTiming(index * (cell + TAB_GAP), { duration: MOTION_BASE, easing: EASE }),
    [index, cell],
  )
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)
  return (
    <View style={styles.tabs} onLayout={onLayout} accessibilityRole="tablist" accessibilityLabel={label}>
      {cell > 0 ? <Animated.View pointerEvents="none" style={[styles.tabThumb, { width: cell }, thumb]} /> : null}
      {options.map((option) => {
        const selected = option.value === value
        const color = selected ? colors.primary : colors.mutedForeground
        const Icon = option.icon
        return (
          <Press
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            pressedScale={0.97}
            style={styles.tab}
          >
            <Icon size={sp(3.5)} color={color} strokeWidth={2} />
            <T size={text.xs} w="medium" c={color} numberOfLines={1} style={{ lineHeight: rem(1) }}>
              {option.label}
            </T>
          </Press>
        )
      })}
    </View>
  )
}

const TAB_PAD = 2
const TAB_GAP = 2

type ButtonVariant = "glass" | "outline" | "destructive" | "ghost"

const BUTTON_TONE: Record<ButtonVariant, { border: string; fill: string; text: string }> = {
  glass: { border: alpha(colors.primary, 0.25), fill: alpha(colors.primary, 0.1), text: colors.primary },
  outline: { border: white(0.15), fill: white(0.03), text: colors.foreground },
  destructive: { border: alpha(colors.destructive, 0.25), fill: alpha(colors.destructive, 0.1), text: colors.destructive },
  ghost: { border: "transparent", fill: "transparent", text: colors.foreground },
}

/**
 * The web's `Button` in the variants and sizes these panels use: `glass` (the
 * tinted ladder-accent CTA), `outline`, `destructive`, `ghost`; default, `sm`
 * and the square `icon`.
 */
export function Btn({
  children,
  onPress,
  variant = "glass",
  size = "default",
  icon: Icon,
  color,
  disabled,
  busy,
  accessibilityLabel,
  style,
}: {
  children?: ReactNode
  onPress: () => void
  variant?: ButtonVariant
  size?: "default" | "sm" | "icon"
  icon?: LucideIcon
  /** Text and icon colour override (the web's `text-muted-foreground` on an outline button). */
  color?: string
  disabled?: boolean
  /** A request is in flight: shows a spinner in place of the icon and ignores presses. */
  busy?: boolean
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
}) {
  const tone = BUTTON_TONE[variant]
  const ink = color ?? tone.text
  const small = size !== "default"
  return (
    <Press
      onPress={onPress}
      disabled={disabled || busy}
      feedback={variant === "destructive" ? "medium" : "light"}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || busy, busy }}
      pressedScale={0.97}
      style={[
        styles.button,
        size === "icon" ? styles.buttonIcon : size === "sm" ? styles.buttonSm : styles.buttonDefault,
        { borderColor: tone.border, backgroundColor: tone.fill },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={ink} />
      ) : Icon ? (
        <Icon size={size === "sm" ? sp(3.5) : sp(4)} color={ink} strokeWidth={2} />
      ) : null}
      {children != null ? (
        <T size={small ? rem(0.8) : text.sm} w="medium" c={ink} numberOfLines={1} style={{ lineHeight: rem(1.25) }}>
          {children}
        </T>
      ) : null}
    </Press>
  )
}

/** The web's `Input`: a bare field (no label of its own). */
export function Input({ style, invalid, ...props }: TextInputProps & { invalid?: boolean }) {
  return (
    <TextInput
      placeholderTextColor={mutedFg(0.6)}
      selectionColor={colors.primary}
      keyboardAppearance="dark"
      {...props}
      style={[styles.input, invalid ? styles.inputInvalid : null, props.editable === false ? styles.inputDisabled : null, style]}
    />
  )
}

/** A small label over a field ("Profile name"). */
export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <T size={text.xs} w="medium" c={colors.mutedForeground} style={{ lineHeight: rem(1) }}>
      {children}
    </T>
  )
}

/** An inline result line under a form: the error (red) or the saved message (yellow). */
export function Note({ kind, children, size = px(11) }: { kind: "error" | "message"; children: ReactNode; size?: number }) {
  return (
    <T
      size={size}
      c={kind === "error" ? colors.destructive : alpha(colors.primary, 0.9)}
      style={{ lineHeight: leading.snug(size) }}
      accessibilityRole={kind === "error" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
    >
      {children}
    </T>
  )
}

/** A dim block that stands in for a card while it loads (`.skeleton`). */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.skeleton, style]} />
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
  panel: {
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.03),
    overflow: "hidden",
  },
  divider: { height: 1, alignSelf: "stretch" },
  chip: { borderRadius: radius.full, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  headingText: { flex: 1, minWidth: 0, alignSelf: "center" },
  headingDescription: { marginTop: sp(0.5) },
  blockTitle: { lineHeight: rem(1.25), letterSpacing: text.sm * 0.025 },
  blockDescription: { marginTop: sp(1) },
  disclosureHeader: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(4) },
  disclosureText: { flex: 1, minWidth: 0 },
  disclosureBody: { paddingHorizontal: sp(4), paddingBottom: sp(4), gap: sp(5) },
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  cardSelected: { borderColor: alpha(colors.primary, 0.35), backgroundColor: alpha(colors.primary, 0.07) },
  option: { padding: sp(3.5) },
  optionTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  optionTitle: { marginTop: sp(2.5), lineHeight: rem(1.25) },
  optionDescription: { marginTop: sp(1) },
  radio: {
    marginTop: sp(1),
    width: sp(4),
    height: sp(4),
    borderRadius: radius.full,
    borderWidth: 1,
    padding: 3,
  },
  radioDot: { flex: 1, borderRadius: radius.full, backgroundColor: colors.primary },
  statTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  statValue: { marginTop: sp(1.5), lineHeight: text.xl, letterSpacing: text.xl * -0.025 },
  track: { width: sp(12), height: sp(7), borderRadius: radius.full, borderWidth: 1 },
  thumb: { position: "absolute", left: 3, top: 3, width: sp(5), height: sp(5), borderRadius: radius.full },
  tabs: {
    flexDirection: "row",
    gap: TAB_GAP,
    padding: TAB_PAD,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  tabThumb: {
    position: "absolute",
    left: TAB_PAD,
    top: TAB_PAD,
    bottom: TAB_PAD,
    borderRadius: radius.md,
    backgroundColor: alpha(colors.primary, 0.1),
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    paddingHorizontal: sp(2),
    borderRadius: radius.md,
  },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1 },
  buttonDefault: { minHeight: sp(11), gap: sp(2), paddingHorizontal: sp(4), borderRadius: radius.xl },
  buttonSm: { minHeight: sp(11), gap: sp(1.5), paddingHorizontal: sp(3.5), borderRadius: radius.lg },
  buttonIcon: { width: sp(11), height: sp(11), borderRadius: radius.lg },
  input: {
    minHeight: sp(10),
    minWidth: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: text.base,
  },
  inputInvalid: { borderColor: colors.destructive },
  inputDisabled: { opacity: 0.5 },
  skeleton: { borderRadius: rem(0.875), backgroundColor: "rgba(52, 58, 66, 0.45)" },
})
