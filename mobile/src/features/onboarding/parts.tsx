/**
 * Plan setup's kit, port of src/components/onboarding/parts.tsx (and the
 * matching rules in onboarding.css): the wizard's context, the step heading,
 * chips, choice cards, the segmented control, the number stepper, the hub ring
 * as an instrument, and the session tiles. Every piece takes its colour from
 * the step it sits in (`useArea`), the way the web's panes set `--ob-area`.
 */
import { Minus, Plus, type LucideIcon } from "lucide-react-native"
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react"
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import Animated, {
  FadeIn,
  FadeInDown,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from "react-native-svg"

import type { WeekDayPlan } from "@/lib/onboarding/training"
import type { OnboardingPrefill } from "@/lib/onboarding/types"
import type { DerivedPlan, WizardDraft, WizardStep } from "@/lib/onboarding/wizard"

import { INK_PCT, STEP_AREA, paneArea, type PaneKey } from "~/features/onboarding/areas"
import { alpha, colors, mutedFg, px, radius, rem, sp, tint, ui, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { ease, easeOut, useTimedValue } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/* ─── wizard context ─────────────────────────────────────── */

export type WizardMode = "first" | "returning" | "redo"

export type SaveState = "idle" | "saving" | "saved" | "error"

export type WizardContextValue = {
  draft: WizardDraft
  /** Merge answers into the draft. */
  update: (patch: Partial<WizardDraft>) => void
  prefill: OnboardingPrefill
  /** Re-reads synced data, after a health source is connected. */
  reloadPrefill: () => Promise<void>
  /** The plan the answers add up to; null until the inputs it needs exist. */
  plan: DerivedPlan | null
  mode: WizardMode
  next: () => void
  back: () => void
  goTo: (step: WizardStep) => void
  /** Persists the draft right now, before the in-app browser opens for a provider sign-in. */
  persistNow: () => void
  /** The provider sign-in came back: the wizard is still here, so it need not reopen on next launch. */
  resumed: () => void
  saveState: SaveState
  saveError: string
  commit: () => void
}

const WizardContext = createContext<WizardContextValue | null>(null)

export const WizardProvider = WizardContext.Provider

export function useWizard(): WizardContextValue {
  const value = useContext(WizardContext)
  if (!value) throw new Error("useWizard must be used inside the setup wizard")
  return value
}

/* ─── the step's colour ──────────────────────────────────── */

export type Area = {
  color: string
  /** Text in the area colour, lightened (`--ob-ink`). */
  ink: string
}

export function areaOf(color: string): Area {
  return { color, ink: tint(color, INK_PCT) }
}

const AreaContext = createContext<Area>(areaOf(STEP_AREA.welcome.color))

/** Each pane holds its own step's colour, so a leaving step fades out in the colour it had. */
/** The step's area colour for everything inside, or `color` in its place. */
export function AreaProvider({ step, color, children }: { step: PaneKey; color?: string; children: ReactNode }) {
  return <AreaContext.Provider value={areaOf(color ?? paneArea(step).color)}>{children}</AreaContext.Provider>
}

export function useArea(): Area {
  return useContext(AreaContext)
}

/* ─── motion ─────────────────────────────────────────────── */

const browser = Platform.OS === "web"

/**
 * `.ob-rise`: children of a step settle in one after another, a 10pt rise over
 * 520ms, 45ms apart. (The browser build fades only; see ~/ui/motion `enter`.)
 */
export function rise(index: number) {
  const delay = 90 + index * 45
  return browser
    ? FadeIn.duration(520).easing(ease).delay(delay)
    : FadeInDown.duration(520).easing(ease).delay(delay).withInitialValues({ transform: [{ translateY: 10 }] })
}

/** `.ob-pop`: swells from 82% past full size and settles, for the hold emblem and a fresh chip. */
export function usePop(index = 0, enabled = true) {
  const scale = useSharedValue(enabled ? 0.82 : 1)
  const opacity = useSharedValue(enabled ? 0 : 1)
  useEffect(() => {
    if (!enabled) return
    const delay = 90 + index * 45
    const config = { easing: easeOut, reduceMotion: ReduceMotion.System }
    scale.value = withDelay(delay, withSequence(withTiming(1.05, { duration: 358, ...config }), withTiming(1, { duration: 192, ...config })))
    opacity.value = withDelay(delay, withTiming(1, { duration: 358, ...config }))
  }, [enabled, index, opacity, scale])
  return useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }))
}

/**
 * `.ob-tick`: a number that just changed settles up from a little below. Still
 * on first render; replays each time `value` changes.
 */
export function Tick({ value, children, style }: { value: string | number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Animated.View key={String(value)} entering={TICK_IN} style={style}>
        {children}
      </Animated.View>
    </LayoutAnimationConfig>
  )
}

const TICK_IN = browser
  ? FadeIn.duration(260).easing(ease)
  : FadeInDown.duration(260).easing(ease).withInitialValues({ opacity: 0.25, transform: [{ translateY: 4 }] })

/* ─── haptics ────────────────────────────────────────────── */

let lastTick = 0

/** One ruler tick. Rate-limited so a fast flick is a purr, not a buzz. */
export function hapticTick() {
  const now = Date.now()
  if (now - lastTick < 28) return
  lastTick = now
  haptic("select")
}

/* ─── surfaces ───────────────────────────────────────────── */

/** `.ob-area-card`: a card that holds one instrument, with the area's colour in its corner. */
export function areaCard(color: string): ViewStyle {
  return {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    backgroundImage: `radial-gradient(120% 90% at 0% 0%, ${wash(color, 11)} 0%, ${wash(color, 0)} 62%)`,
  }
}

/** `.ob-hero-card`: the lead instrument of a step, a stronger wash, like the grade hero. */
export function heroCard(color: string): ViewStyle {
  return {
    overflow: "hidden",
    borderRadius: radius["3xl"],
    borderWidth: 1,
    borderColor: white(0.09),
    backgroundColor: white(0.03),
    backgroundImage: [
      `radial-gradient(120% 150% at 0% 0%, ${wash(color, 17)} 0%, ${wash(color, 0)} 58%)`,
      `radial-gradient(90% 120% at 100% 100%, ${wash(color, 7)} 0%, ${wash(color, 0)} 62%)`,
    ].join(", "),
    boxShadow: `inset 0 1px 0 ${white(0.08)}`,
  }
}

/** `.ob-tile`: the area's icon in its tinted tile, as in a hub section header. */
export function IconTile({ icon: Icon, size, quiet = false }: { icon: LucideIcon; size: number; quiet?: boolean }) {
  const { color } = useArea()
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size },
        quiet
          ? { borderColor: white(0.1), backgroundColor: white(0.05) }
          : { borderColor: wash(color, 28), backgroundColor: wash(color, 10) },
      ]}
    >
      <Icon size={size >= sp(11) ? sp(5) : ui(18)} color={quiet ? colors.mutedForeground : color} strokeWidth={1.75} />
    </View>
  )
}

/* ─── step chrome ────────────────────────────────────────── */

/**
 * The head of a step, set like a hub section header: the area's icon tile, the
 * question in the area's colour, and a supporting line underneath. `icon` stands in for the step's own.
 */
export function StepHeading({
  step,
  title,
  icon,
  children,
}: {
  step: PaneKey
  title: ReactNode
  icon?: LucideIcon
  children?: ReactNode
}) {
  const { ink } = useArea()
  return (
    <View style={styles.heading}>
      <Animated.View entering={rise(0)} style={styles.headingRow}>
        <IconTile icon={icon ?? paneArea(step).icon} size={sp(11)} />
        <T size={rem(1.375)} w="semibold" c={ink} style={styles.title} accessibilityRole="header">
          {title}
        </T>
      </Animated.View>
      {children ? (
        <Animated.View entering={rise(1)}>
          <T size={px(13)} c={colors.mutedForeground} style={styles.lead}>
            {children}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

/** Small caps label over an instrument, with an optional reading on the right. */
export function CardHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.cardHeading}>
      <T v="hudMicro" numberOfLines={1} style={styles.shrink}>
        {title}
      </T>
      {children != null ? <View style={styles.cardReading}>{children}</View> : null}
    </View>
  )
}

/** The reading on the right of a CardHeading, as text. */
export function Reading({ children }: { children: ReactNode }) {
  return (
    <T size={px(11)} tabular c={colors.mutedForeground}>
      {children}
    </T>
  )
}

/** `.ob-chip`: small caps chip (Recommended, Live, Current). */
export function Chip({ children, tone = "area", dot = false }: { children: ReactNode; tone?: "area" | "quiet" | "warn"; dot?: boolean }) {
  const { color, ink } = useArea()
  const surface =
    tone === "quiet"
      ? { borderColor: white(0.09), backgroundColor: white(0.05) }
      : tone === "warn"
        ? { borderColor: "rgba(252, 211, 77, 0.22)", backgroundColor: "rgba(252, 211, 77, 0.09)" }
        : { borderColor: wash(color, 26), backgroundColor: wash(color, 11) }
  const text = tone === "quiet" ? colors.mutedForeground : tone === "warn" ? "#fde68a" : ink
  return (
    <View style={[styles.chip, surface]}>
      {dot ? <View style={[styles.chipDot, { backgroundColor: text, boxShadow: `0 0 6px ${text}` }]} /> : null}
      <T size={rem(0.5625)} w="bold" c={text} style={styles.chipText} numberOfLines={1}>
        {children}
      </T>
    </View>
  )
}

/* ─── choices ────────────────────────────────────────────── */

/** The radio dot, as on the kit's option card: a ring that fills in the area colour. */
function Radio({ selected }: { selected: boolean }) {
  const { color } = useArea()
  const on = useTimedValue(selected ? 1 : 0, { duration: 280, easing: ease })
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: on.value }] }))
  return (
    <View style={[styles.radio, { borderColor: selected ? color : alpha(colors.mutedForeground, 0.4) }]}>
      <Animated.View style={[styles.radioDot, { backgroundColor: color, boxShadow: `0 0 8px ${wash(color, 60)}` }, dot]} />
    </View>
  )
}

type ChoiceCardProps = {
  selected: boolean
  onSelect: () => void
  icon?: LucideIcon
  /** Drawn in place of the icon tile, e.g. a small level meter. */
  glyph?: ReactNode
  title: ReactNode
  description?: ReactNode
  /** Small chip at the end of the title row. */
  badge?: ReactNode
  /** Detail that opens when the card is selected. */
  detail?: ReactNode
  /** Always-visible content across the full width of the card, under everything else. */
  footer?: ReactNode
  index?: number
  disabled?: boolean
  /** Centre the leading glyph on the text (the activity cards). */
  centered?: boolean
  accessibilityLabel?: string
  accessibilityHint?: string
}

/** One option in a single-choice step: the kit's surface card, selected in the area colour. */
export function ChoiceCard({
  selected,
  onSelect,
  icon,
  glyph,
  title,
  description,
  badge,
  detail,
  footer,
  index = 0,
  disabled,
  centered = false,
  accessibilityLabel,
  accessibilityHint,
}: ChoiceCardProps) {
  const { color } = useArea()
  const lit = useTimedValue(selected ? 1 : 0, { duration: 220 })
  const highlight = useAnimatedStyle(() => ({ opacity: lit.value }))
  return (
    <Animated.View entering={rise(index)}>
      <Press
        onPress={() => {
          if (!selected) haptic("select")
          onSelect()
        }}
        feedback={false}
        pressedScale={0.985}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled }}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={styles.choice}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.choiceLit,
            {
              borderColor: wash(color, 40),
              backgroundColor: wash(color, 4),
              backgroundImage: `radial-gradient(120% 110% at 0% 0%, ${wash(color, 13)} 0%, ${wash(color, 0)} 64%)`,
            },
            highlight,
          ]}
        />
        <View style={[styles.choiceRow, centered && styles.centered]}>
          {glyph ? (
            <View style={styles.glyph}>{glyph}</View>
          ) : icon ? (
            <IconTile icon={icon} size={sp(10)} quiet={!selected} />
          ) : null}
          <View style={styles.choiceText}>
            <View style={styles.choiceTitleRow}>
              <T v="sm" w="semibold" style={styles.choiceTitle}>
                {title}
              </T>
              {badge}
            </View>
            {description ? (
              <T v="xs" c={colors.mutedForeground} style={styles.choiceDescription}>
                {description}
              </T>
            ) : null}
            {detail ? (
              <Collapse open={selected} duration={380}>
                {detail}
              </Collapse>
            ) : null}
          </View>
          <View style={[styles.radioWrap, centered && styles.radioCentered]}>
            <Radio selected={selected} />
          </View>
        </View>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </Press>
    </Animated.View>
  )
}

/** The divider-topped block a selected card opens to (`mt-2.5 border-t pt-2.5`). */
export function DetailBlock({ children }: { children: ReactNode }) {
  return <View style={styles.detailBlock}>{children}</View>
}

export type SegmentOption<T extends string | number> = {
  value: T
  label: ReactNode
  /** Second, smaller line. */
  sub?: ReactNode
  accessibilityLabel?: string
}

/** A few options in one tray with a sliding thumb in the step's colour (`.ob-seg`). */
export function AreaSegmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  style,
}: {
  value: T | null
  onChange: (value: T) => void
  options: readonly SegmentOption<T>[]
  /** Accessible name of the group. */
  label: string
  style?: StyleProp<ViewStyle>
}) {
  const { color, ink } = useArea()
  const [width, setWidth] = useState(0)
  const at = options.findIndex((option) => option.value === value)
  const n = options.length
  // The thumb's width and each slot's stride, in points; worklets read numbers only.
  const slot = width > 0 ? (width - PAD * 2 - (n - 1) * GAP) / n : 0
  const target = Math.max(at, 0) * (slot + GAP)
  const shown = at >= 0 && slot > 0
  const x = useSharedValue(0)
  const placed = useRef(false)
  useEffect(() => {
    if (!shown) {
      placed.current = false
      return
    }
    // The thumb lands where it belongs the first time it shows, and glides after that.
    if (!placed.current) {
      placed.current = true
      x.value = target
      return
    }
    x.value = withTiming(target, { duration: 280, easing: ease, reduceMotion: ReduceMotion.System })
  }, [shown, target, x])
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.seg, style]}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {shown ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.segThumb, { width: slot, borderColor: wash(color, 30), backgroundColor: wash(color, 12) }, thumb]}
        />
      ) : null}
      {options.map((option) => {
        const on = option.value === value
        return (
          <Press
            key={String(option.value)}
            feedback={false}
            pressedScale={0.97}
            onPress={() => {
              if (!on) haptic("select")
              onChange(option.value)
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={option.accessibilityLabel}
            style={styles.segOption}
          >
            <T size={px(13)} w="semibold" c={on ? ink : colors.mutedForeground} numberOfLines={1} style={styles.segLabel}>
              {option.label}
            </T>
            {option.sub != null ? (
              <T size={px(10)} tabular c={colors.mutedForeground} numberOfLines={1} style={styles.segSub}>
                {option.sub}
              </T>
            ) : null}
          </Press>
        )
      })}
    </View>
  )
}

const PAD = 2
const GAP = 2

/* ─── numbers ────────────────────────────────────────────── */

/** Steps `value` onto the step grid, so 2,187 + 25 reads 2,200, not 2,212. */
export function stepOnGrid(value: number, step: number, direction: 1 | -1): number {
  return direction > 0 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step
}

/** `.ob-round`: round − / + beside a number, like the round add button on a hub area. */
export function RoundButton({
  icon: Icon,
  size,
  quiet = false,
  disabled,
  onPress,
  accessibilityLabel,
}: {
  icon: LucideIcon
  size: number
  quiet?: boolean
  disabled?: boolean
  onPress: () => void
  accessibilityLabel: string
}) {
  const { color } = useArea()
  const surface = quiet
    ? { borderColor: white(0.1), backgroundColor: white(0.03) }
    : { borderColor: wash(color, 26), backgroundColor: wash(color, 9) }
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback={false}
      pressedScale={0.9}
      accessibilityLabel={accessibilityLabel}
      hitSlop={Math.max(0, (44 - size) / 2)}
      style={[styles.round, { width: size, height: size }, surface, disabled && styles.roundDisabled]}
    >
      <Icon size={size >= sp(11) ? sp(4) : sp(3.5)} color={quiet ? colors.foreground : tint(color, 68)} strokeWidth={2} />
    </Press>
  )
}

/**
 * A number with − / + either side. Tapping the number turns it into a field,
 * for anyone who would rather type the figure than step to it.
 */
export function NumberStepper({
  value,
  onChange,
  step,
  min,
  max,
  label,
  unit,
  style,
}: {
  value: number
  onChange: (value: number) => void
  step: number
  min: number
  max: number
  /** Accessible name of the quantity, e.g. "Protein". */
  label: string
  unit?: string
  style?: StyleProp<ViewStyle>
}) {
  const [text, setText] = useState<string | null>(null)
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const parse = (raw: string) => {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? Math.round(parsed) : null
  }
  const commit = () => {
    if (text == null) return
    const parsed = parse(text)
    if (parsed != null) onChange(clamp(parsed))
    setText(null)
  }
  const bump = (direction: 1 | -1) => {
    haptic("select")
    onChange(clamp(stepOnGrid(value, step, direction)))
  }
  const shown = value.toLocaleString("en-US")

  return (
    <View style={[styles.stepper, style]}>
      <RoundButton icon={Minus} size={sp(8)} quiet disabled={value <= min} onPress={() => bump(-1)} accessibilityLabel={`Decrease ${label}`} />
      {text == null ? (
        <Press
          onPress={() => setText(String(value))}
          feedback={false}
          pressedOpacity={0.6}
          pressedScale={1}
          accessibilityLabel={`${label}: ${shown}${unit ? ` ${unit}` : ""}. Tap to type a value.`}
          style={styles.stepperValue}
        >
          <Tick value={value}>
            <View style={styles.stepperNumber}>
              <T v="base" w="semibold" tabular style={styles.tight}>
                {shown}
              </T>
              {unit ? (
                <T size={px(11)} w="medium" c={colors.mutedForeground} style={styles.unit}>
                  {unit}
                </T>
              ) : null}
            </View>
          </Tick>
        </Press>
      ) : (
        <TextInput
          autoFocus
          accessibilityLabel={label}
          value={text}
          onChangeText={(raw) => {
            const clean = raw.replace(/[^\d.]/g, "")
            setText(clean)
            // Live, so a step change with the keyboard still up keeps what was typed.
            const parsed = parse(clean)
            if (parsed != null && parsed >= min && parsed <= max) onChange(parsed)
          }}
          onBlur={commit}
          onSubmitEditing={commit}
          selectTextOnFocus
          keyboardType="number-pad"
          returnKeyType="done"
          keyboardAppearance="dark"
          selectionColor={colors.foreground}
          style={styles.stepperInput}
        />
      )}
      <RoundButton icon={Plus} size={sp(8)} quiet disabled={value >= max} onPress={() => bump(1)} accessibilityLabel={`Increase ${label}`} />
    </View>
  )
}

/* ─── ring instrument ────────────────────────────────────── */

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** Same geometry as the hub's ProgressRing (features/hub/ProgressRing.tsx). */
const RING_RADIUS = 34
const RING_TRACK = 38
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
const STEEL = "#3f4650"

/** The web's `--hub-ring-size`: clamp(4.5rem, 11svh, 6rem), as RingsArea sizes the hub's rings. */
export function useRingSize(): number {
  const { height } = useWindowDimensions()
  return Math.max(rem(4.5), Math.min(height * 0.11, rem(6)))
}

/**
 * One hub ring: steel bezel, tick marks, an arc in the area's colour, the icon
 * and reading in the middle, and its name underneath. Built to the same
 * measurements as the rings on the overview, so what the wizard shows is what
 * the hub will show.
 */
export function InstrumentRing({
  fraction,
  color,
  icon: Icon,
  value,
  label,
  caption,
  index = 0,
  size,
}: {
  /** How much of the ring is lit, 0 to 1. */
  fraction: number
  color: string
  icon: LucideIcon
  /** Reading in the middle of the ring. */
  value: string
  label: string
  caption?: string
  /** Stagger position among sibling rings. */
  index?: number
  size: number
}) {
  const gradientId = "obRing" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const lit = Math.min(1, Math.max(0, fraction))
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withDelay(160 + index * 110, withTiming(lit, { duration: 920, easing: ease, reduceMotion: ReduceMotion.System }))
  }, [index, lit, progress])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: RING_CIRCUMFERENCE * (1 - progress.value) }))
  const pop = usePop(index + 1)

  return (
    <View
      style={styles.ring}
      accessible
      accessibilityLabel={`${label}: ${value}${caption ? `, ${caption.replace(/^\/\s*/, "")}` : ""}`}
    >
      <Animated.View style={[{ width: size, height: size }, pop]}>
        <View style={[styles.ringWell, { borderRadius: size }]} />
        <Svg width={size} height={size} viewBox="0 0 88 88" style={styles.rotated}>
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={1} />
              <Stop offset="0.55" stopColor={color} stopOpacity={0.85} />
              <Stop offset="1" stopColor={color} stopOpacity={0.55} />
            </LinearGradient>
          </Defs>
          <Circle cx={44} cy={44} r={RING_TRACK + 2} fill="none" stroke={STEEL} strokeWidth={0.6} opacity={0.32} />
          <Circle cx={44} cy={44} r={RING_TRACK} fill="none" stroke="#343a42" strokeWidth={2.5} opacity={0.26} />
          <Circle cx={44} cy={44} r={RING_RADIUS} fill="none" stroke={colors.muted} strokeWidth={5} opacity={0.6} />
          <AnimatedCircle
            cx={44}
            cy={44}
            r={RING_RADIUS}
            fill="none"
            stroke={color}
            strokeOpacity={0.16}
            strokeWidth={10}
            strokeDasharray={RING_CIRCUMFERENCE}
            animatedProps={arc}
          />
          <AnimatedCircle
            cx={44}
            cy={44}
            r={RING_RADIUS}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={5}
            strokeDasharray={RING_CIRCUMFERENCE}
            animatedProps={arc}
          />
          {Array.from({ length: 12 }, (_, i) => {
            const major = i % 3 === 0
            return (
              <Line
                key={i}
                x1={44}
                y1={major ? 2.5 : 4}
                x2={44}
                y2={major ? 7 : 6}
                stroke="#4a515b"
                strokeWidth={major ? 1 : 0.55}
                opacity={major ? 0.42 : 0.22}
                transform={`rotate(${i * 30} 44 44)`}
              />
            )
          })}
        </Svg>
        <View style={styles.ringCenter} pointerEvents="none">
          <Icon size={sp(4)} color={color} strokeWidth={2} />
          <T v="hudStat" style={styles.ringValue} numberOfLines={1}>
            {value}
          </T>
        </View>
      </Animated.View>
      <View style={styles.ringLabels}>
        <T v="hudLabel">{label}</T>
        {caption != null ? (
          <T v="hudCaption" numberOfLines={1}>
            {caption}
          </T>
        ) : null}
      </View>
    </View>
  )
}

/* ─── training marks ─────────────────────────────────────── */

/**
 * A row of sessions or weekdays, set like the hub's "last 7 days" tiles: a
 * tile per slot, lit and labelled with what is trained, its day underneath.
 */
export function SessionTiles({ week, compact = false }: { week: WeekDayPlan[]; compact?: boolean }) {
  const { color, ink } = useArea()
  return (
    <View style={styles.tiles} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {week.map((day, index) => (
        <View key={index} style={styles.tileSlot}>
          <View
            style={[
              styles.sessionTile,
              { height: compact ? sp(6) : sp(8) },
              day.focus
                ? { borderColor: wash(color, 32), backgroundColor: wash(color, 12) }
                : { borderColor: white(0.06), backgroundColor: white(0.03) },
            ]}
          >
            <T size={px(10)} w="semibold" c={day.focus ? ink : mutedFg(0.35)} numberOfLines={1} style={styles.tileText}>
              {day.focus ?? "·"}
            </T>
          </View>
          <T size={px(10)} c={mutedFg(0.65)}>
            {day.day}
          </T>
        </View>
      ))}
    </View>
  )
}

/** How a week reads for a screen reader, since the tiles themselves are decorative. */
export function describeWeek(week: WeekDayPlan[]): string {
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
  return week
    .map((day, index) => (day.focus ? `${names[index]} ${day.focus}` : null))
    .filter(Boolean)
    .join(", ")
}

/* ─── type ───────────────────────────────────────────────── */

/** Kelly Slab headline on the welcome and the last screen. */
export const display = { fontFamily: "KellySlab_400Regular", letterSpacing: 0 }

/** Geist's lightest face, for the big weight reading. */
export const extraLight = "Geist_200ExtraLight"

export const relaxed = (size: number) => Math.round(size * 162.5) / 100

const styles = StyleSheet.create({
  heading: { marginBottom: sp(4) },
  headingRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  title: { flex: 1, minWidth: 0, lineHeight: rem(1.375) * 1.2, letterSpacing: rem(1.375) * -0.018 },
  lead: { marginTop: sp(3), lineHeight: relaxed(px(13)) },
  tile: { alignItems: "center", justifyContent: "center", borderRadius: radius.xl, borderWidth: 1 },
  cardHeading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  cardReading: { flexShrink: 0, flexDirection: "row", alignItems: "baseline" },
  shrink: { flexShrink: 1, minWidth: 0 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: rem(0.3),
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: rem(0.45),
    paddingVertical: rem(0.125),
    flexShrink: 0,
  },
  chipDot: { width: rem(0.3125), height: rem(0.3125), borderRadius: 999 },
  chipText: { letterSpacing: rem(0.5625) * 0.14, textTransform: "uppercase", lineHeight: rem(0.5625) * 1.5 },
  choice: {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
    padding: sp(3.5),
  },
  choiceLit: { ...absoluteFill, top: -1, left: -1, right: -1, bottom: -1, borderRadius: radius["2xl"], borderWidth: 1 },
  choiceRow: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  centered: { alignItems: "center" },
  glyph: { width: sp(10), height: sp(10), alignItems: "center", justifyContent: "center" },
  choiceText: { flex: 1, minWidth: 0 },
  choiceTitleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(2), rowGap: sp(1) },
  choiceTitle: { lineHeight: rem(0.875) * 1.25 },
  choiceDescription: { marginTop: sp(1), lineHeight: relaxed(rem(0.75)) },
  radioWrap: { paddingTop: sp(0.5) },
  radioCentered: { paddingTop: 0 },
  radio: { width: rem(1.125), height: rem(1.125), borderRadius: 999, borderWidth: 1, padding: 3 },
  radioDot: { flex: 1, borderRadius: 999 },
  footer: { marginTop: sp(3) },
  detailBlock: { marginTop: sp(2.5), borderTopWidth: 1, borderTopColor: white(0.07), paddingTop: sp(2.5) },
  seg: {
    flexDirection: "row",
    gap: GAP,
    padding: PAD,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  segThumb: { position: "absolute", top: PAD, bottom: PAD, left: PAD, borderRadius: radius.xl - 3, borderWidth: 1 },
  segOption: { flex: 1, minWidth: 0, minHeight: sp(10), alignItems: "center", justifyContent: "center", paddingVertical: sp(2), paddingHorizontal: sp(1) },
  segLabel: { lineHeight: px(13) * 1.25, textAlign: "center" },
  segSub: { marginTop: sp(0.5), textAlign: "center" },
  round: { alignItems: "center", justifyContent: "center", borderRadius: 999, borderWidth: 1 },
  roundDisabled: { opacity: 0.3 },
  stepper: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  stepperValue: { flex: 1, minWidth: 0, minHeight: sp(8), alignItems: "center", justifyContent: "center" },
  stepperNumber: { flexDirection: "row", alignItems: "baseline" },
  tight: { letterSpacing: rem(1) * -0.025 },
  unit: { marginLeft: sp(0.5) },
  stepperInput: {
    flex: 1,
    minWidth: 0,
    height: sp(8),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.25),
    backgroundColor: white(0.05),
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: rem(1),
    textAlign: "center",
    padding: 0,
    fontVariant: ["tabular-nums"],
  },
  ring: { flex: 1, minWidth: 0, alignItems: "center", gap: sp(1.5) },
  ringWell: {
    position: "absolute",
    top: "12%",
    left: "12%",
    right: "12%",
    bottom: "12%",
    opacity: 0.8,
    backgroundImage: "radial-gradient(circle, rgba(52, 58, 66, 0.18) 0%, rgba(28, 32, 37, 0.1) 42%, rgba(28, 32, 37, 0) 72%)",
  },
  rotated: { transform: [{ rotate: "-90deg" }] },
  ringCenter: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  ringValue: { marginTop: sp(0.5) },
  ringLabels: { alignItems: "center", minWidth: 0 },
  tiles: { flexDirection: "row", gap: sp(1) },
  tileSlot: { flex: 1, minWidth: 0, alignItems: "center", gap: sp(1) },
  sessionTile: { alignSelf: "stretch", alignItems: "center", justifyContent: "center", borderRadius: radius.lg, borderWidth: 1, overflow: "hidden" },
  tileText: { letterSpacing: px(10) * -0.025, lineHeight: px(10) * 1.3 },
})
