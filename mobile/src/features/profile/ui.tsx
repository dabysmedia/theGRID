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
  LayoutAnimationConfig,
  ReduceMotion,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

import { alpha, colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { lateBy, useArrivedAt, useDeferLag } from "~/ui/Defer"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { enter, useMotionReduced } from "~/ui/motion"

import { ENTER_SPAN, enterStart, useCascade } from "~/features/profile/cascade"
import { Reveal, TW_EASE, TintSwap, ToneLayer, ValueChange, useHeld, useToneStyle } from "~/features/profile/motion"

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
 *
 * Inside a view's timeline (./cascade: the profile, Settings or Habits in the
 * hub) it plays nothing on mount: it takes a slice of that timeline instead,
 * placed by its `delay` (or at `at`), and drops in from above with the rest
 * of the sweep each time the view comes in (and leaves the same way).
 */
export function Enter({
  children,
  delay = 0,
  at,
  distance = 10,
  duration = 520,
  style,
}: {
  children: ReactNode
  delay?: number
  /** Where it starts on a view's timeline (0–1), in place of the place its `delay` gives it. */
  at?: number
  distance?: number
  duration?: number
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const reveal = useCascade()?.reveal ?? null
  const start = at ?? enterStart(delay)
  // On a pushed screen: timed from its arrival, even when built late (a Defer) or ahead, out of sight.
  const lag = useDeferLag()
  const arrivedAt = useArrivedAt()
  const p = useSharedValue(reduced || reveal ? 1 : 0)
  useEffect(() => {
    if (reveal) return
    if (reduced) {
      p.value = 1
      return
    }
    // Built ahead: it waits for the screen to be shown.
    if (arrivedAt === null) return
    p.value = withDelay(Math.max(0, delay - lateBy(arrivedAt, lag)), withTiming(1, { duration, easing: EASE }))
  }, [p, reduced, delay, duration, reveal, lag, arrivedAt])
  const animated = useAnimatedStyle(() => {
    if (reveal) {
      const x = Math.min(1, Math.max(0, (reveal.value - start) / ENTER_SPAN))
      const q = 1 - (1 - x) * (1 - x) * (1 - x)
      return { opacity: q, transform: [{ translateY: -(1 - q) * distance }] }
    }
    return { opacity: p.value, transform: [{ translateY: (1 - p.value) * distance }] }
  })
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

const CHIP_NEUTRAL = { borderColor: white(0.1), backgroundColor: white(0.05) }
const CHIP_PRIMARY = { borderColor: alpha(colors.primary, 0.2), backgroundColor: alpha(colors.primary, 0.1) }

/**
 * Icon in a tinted circle: the marker that leads every section heading. A
 * change of tone (an option card being chosen) fades over 200ms, as the
 * web's `transition-colors duration-200` does.
 */
export function IconChip({ icon: Icon, tone = "primary", size = "md" }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" }) {
  const edge = size === "sm" ? sp(8) : sp(10)
  const primary = tone === "primary"
  const surface = useToneStyle(primary, CHIP_NEUTRAL, CHIP_PRIMARY, 200)
  return (
    <Animated.View style={[styles.chip, { width: edge, height: edge }, surface]}>
      <TintSwap
        on={primary}
        style={styles.chipIcon}
        render={(active) => (
          <Icon size={size === "sm" ? sp(3.5) : sp(4)} color={active ? colors.primary : colors.mutedForeground} strokeWidth={2} />
        )}
      />
    </Animated.View>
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
 * keep their state and data. With `lazy` it waits for its first open to
 * mount (a settings form is a lot to build for a card that may stay shut)
 * and stays mounted after.
 */
export function Disclosure({
  title,
  description,
  icon,
  children,
  defaultOpen = false,
  lazy = false,
}: {
  title: string
  description?: string
  icon: LucideIcon
  children: ReactNode
  defaultOpen?: boolean
  lazy?: boolean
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
      <Collapse open={open} lazy={lazy} duration={DISCLOSURE_MS}>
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
  const dot = useDerivedValue(
    () => withTiming(selected ? 1 : 0, { duration: MOTION_BASE, easing: EASE, reduceMotion: ReduceMotion.System }),
    [selected],
  )
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: dot.value }] }))
  // The card's border and fill (`.ui-press`, 180ms) and the ring's colour (200ms) fade with the choice.
  const ring = useDerivedValue(
    () => withTiming(selected ? 1 : 0, { duration: 200, easing: TW_EASE, reduceMotion: ReduceMotion.System }),
    [selected],
  )
  const ringStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(ring.value, [0, 1], [RING_OFF, colors.primary]),
  }))
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      pressedScale={0.985}
      style={[styles.card, styles.cardClear, styles.option, style]}
    >
      <ToneLayer on={selected} off={CARD_IDLE} onTone={CARD_SELECTED} radius={radius.xl} />
      <View style={styles.optionTop}>
        <IconChip icon={icon} size="sm" tone={selected ? "primary" : "neutral"} />
        <Animated.View style={[styles.radio, ringStyle]}>
          <Animated.View style={[styles.radioDot, dotStyle]} />
        </Animated.View>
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
  // The thumb slides and recolours over `--motion-base`; the track's colours follow in 200ms (SwitchTrack).
  const on = useDerivedValue(
    () => withTiming(checked ? 1 : 0, { duration: MOTION_BASE, easing: EASE, reduceMotion: ReduceMotion.System }),
    [checked],
  )
  const thumb = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [THUMB_OFF, colors.primary]),
    transform: [{ translateX: on.value * THUMB_TRAVEL }],
  }))
  const track = useToneStyle(checked, TRACK_OFF, TRACK_ON, 200)
  return (
    <Press
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityLabel}
      pressedScale={1}
      hitSlop={8}
      style={styles.trackTarget}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.thumb, thumb]} />
      </Animated.View>
    </Press>
  )
}

const THUMB_OFF = alpha(colors.foreground, 0.85)
// Worked out here, not in the worklets: the UI thread cannot call sp() or mutedFg().
const THUMB_TRAVEL = sp(5)
const RING_OFF = mutedFg(0.35)
const TRACK_OFF = { borderColor: white(0.15), backgroundColor: white(0.06) }
const TRACK_ON = { borderColor: alpha(colors.primary, 0.45), backgroundColor: alpha(colors.primary, 0.25) }
const CARD_IDLE = { borderColor: white(0.1), backgroundColor: white(0.025) }
const CARD_SELECTED = { borderColor: alpha(colors.primary, 0.35), backgroundColor: alpha(colors.primary, 0.07) }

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
    () => withTiming(index * (cell + TAB_GAP), { duration: MOTION_BASE, easing: EASE, reduceMotion: ReduceMotion.System }),
    [index, cell],
  )
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)
  return (
    <View style={styles.tabs} onLayout={onLayout} accessibilityRole="tablist" accessibilityLabel={label}>
      {cell > 0 ? <Animated.View pointerEvents="none" style={[styles.tabThumb, { width: cell }, thumb]} /> : null}
      {options.map((option) => {
        const selected = option.value === value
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
            {/* The label takes the accent as the thumb arrives (`transition-[color] duration-200`). */}
            <TintSwap
              on={selected}
              style={styles.tabLabel}
              render={(active) => {
                const color = active ? colors.primary : colors.mutedForeground
                return (
                  <>
                    <Icon size={sp(3.5)} color={color} strokeWidth={2} />
                    <T size={text.xs} w="medium" c={color} numberOfLines={1} style={{ lineHeight: rem(1) }}>
                      {option.label}
                    </T>
                  </>
                )
              }}
            />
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
  // A save in flight: the spinner fades in over the icon and a changed label ("Saving…") settles in.
  const labelKey = typeof children === "string" || typeof children === "number" ? String(children) : null
  const label =
    children != null ? (
      <T size={small ? rem(0.8) : text.sm} w="medium" c={ink} numberOfLines={1} style={{ lineHeight: rem(1.25) }}>
        {children}
      </T>
    ) : null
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
      {/* The spinner and the icon fade in as they trade places. Enter only: a button
          often sits inside a view that animates out, and exits must not nest. */}
      <LayoutAnimationConfig skipEntering>
        {busy ? (
          <Animated.View key="busy" entering={enter.fade}>
            <ActivityIndicator size="small" color={ink} />
          </Animated.View>
        ) : Icon ? (
          <Animated.View key="icon" entering={enter.fade}>
            <Icon size={size === "sm" ? sp(3.5) : sp(4)} color={ink} strokeWidth={2} />
          </Animated.View>
        ) : null}
        {label && labelKey != null ? (
          <ValueChange value={labelKey} style={styles.buttonLabel}>
            {label}
          </ValueChange>
        ) : (
          label
        )}
      </LayoutAnimationConfig>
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

/**
 * A result line that grows in under a form when there is something to say
 * and folds away with its words when it clears. Pass the column's `gap`.
 */
export function NoteReveal({
  kind,
  text: message,
  size,
  gap = 0,
}: {
  kind: "error" | "message"
  text: string | null | undefined
  size?: number
  gap?: number
}) {
  const held = useHeld(message)
  return (
    <Reveal open={Boolean(message)} gap={gap}>
      <Note kind={kind} size={size}>
        {held ?? ""}
      </Note>
    </Reveal>
  )
}

/**
 * A dim block that stands in for a card while it loads (`.skeleton`), with
 * the web's soft light sweeping across it every 1.6s. `sweep={false}` for
 * the plain placeholder blocks the web draws without it.
 */
export function Skeleton({ style, sweep = true }: { style?: StyleProp<ViewStyle>; sweep?: boolean }) {
  const reduced = useMotionReduced()
  const [width, setWidth] = useState(0)
  const p = useSharedValue(0)
  const sweeping = sweep && !reduced && width > 0
  useEffect(() => {
    if (!sweeping) {
      cancelAnimation(p)
      return
    }
    p.value = 0
    p.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) }), -1)
    return () => cancelAnimation(p)
  }, [p, sweeping])
  const light = useAnimatedStyle(() => ({ transform: [{ translateX: (p.value * 2 - 1) * width }] }))
  return (
    <View
      style={[styles.skeleton, style]}
      onLayout={sweep ? (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width) : undefined}
    >
      {sweeping ? (
        <Animated.View pointerEvents="none" style={[styles.fill, light]}>
          <LinearGradient
            colors={["rgba(255, 255, 255, 0)", "rgba(255, 255, 255, 0)", white(0.07), "rgba(255, 255, 255, 0)", "rgba(255, 255, 255, 0)"]}
            locations={[0, 0.2, 0.5, 0.8, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.fill}
          />
        </Animated.View>
      ) : null}
    </View>
  )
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
  chipIcon: { flex: 1, alignItems: "center", justifyContent: "center" },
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
  cardClear: { borderColor: "transparent", backgroundColor: "transparent" },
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
  trackTarget: { width: sp(12), height: sp(7), borderRadius: radius.full },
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
  tabLabel: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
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
  buttonLabel: { flexShrink: 1, minWidth: 0 },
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
  skeleton: { borderRadius: rem(0.875), backgroundColor: "rgba(52, 58, 66, 0.45)", overflow: "hidden" },
})
