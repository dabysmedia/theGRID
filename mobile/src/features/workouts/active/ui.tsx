/**
 * Shared pieces of the live workout: the bottom sheet (src/components/workouts/ActiveWorkoutSheet.tsx), the
 * centred dialog the web's `Dialog` gives its pickers and confirmations, the accent call-to-action
 * (`glassCtaButtonClass`), the switch track, the `aw-rise` entrance and small hooks. Sheets and dialogs are
 * drawn inside the workout's own surface, as on the web, so one can follow another without a modal hand-off.
 */
import { LoaderCircle, X } from "lucide-react-native"
import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native"
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path, Rect } from "react-native-svg"

import { accents, alpha, colors, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, timing } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { fontFamily, T } from "~/ui/Text"

import { useToggle } from "../motion"

/** `text-primary/NN`, `bg-primary/[0.NN]`. */
export const primary = (opacity: number) => alpha(colors.primary, opacity)
/** The lime the web writes as `rgba(196,214,50,…)` in its glows and inset rings. */
export const lime = (opacity: number) => `rgba(196, 214, 50, ${opacity})`

export const SURFACE = "#070a0e"
export const SHEET = "#0b0f14"
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1)

/** The web's `glassCtaButtonClass`: a soft pill tinted with the accent. */
export const ctaSurface: ViewStyle = {
  borderWidth: 1,
  borderColor: primary(0.25),
  backgroundColor: primary(0.1),
}

/** The web's `surfaceCardClass`: an inset card. */
export const cardSurface: ViewStyle = {
  borderRadius: radius.xl,
  borderWidth: 1,
  borderColor: white(0.1),
  backgroundColor: white(0.025),
}

/** Seconds since `startedAt`, ticking once a second. */
export function useElapsedSeconds(startedAt: string): number {
  const start = new Date(startedAt).getTime()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  return Math.max(0, Math.floor((now - start) / 1000))
}

/** Height of the on-screen keyboard, 0 when it is down. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) =>
      setHeight(event.endCoordinates.height),
    )
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return height
}

/** The web's `aw-rise`: content settles up into place, optionally after a delay. */
export function Rise({ delay = 0, children, style }: { delay?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withDelay(delay, withTiming(1, { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [delay, progress])
  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 14 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** The accent call-to-action. */
export function Cta({
  children,
  onPress,
  disabled,
  style,
  accessibilityLabel,
  feedback = "medium",
}: {
  children: ReactNode
  onPress: () => void
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  feedback?: "select" | "light" | "medium" | false
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback={feedback}
      accessibilityLabel={accessibilityLabel}
      style={[styles.cta, ctaSurface, style]}
    >
      {children}
    </Press>
  )
}

/**
 * The web's `SwitchTrack`, drawn only: the row around it is the switch. The track's colours fade over 200ms
 * and the thumb slides and recolours on the motion curve, as on the web.
 */
export function SwitchTrack({ checked }: { checked: boolean }) {
  const slide = useToggle(checked, timing.base.duration, ease)
  const fade = useToggle(checked, 200)
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fade.value, [0, 1], [TRACK_OFF, TRACK_ON]),
    borderColor: interpolateColor(fade.value, [0, 1], [TRACK_BORDER_OFF, TRACK_BORDER_ON]),
  }))
  const thumb = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(slide.value, [0, 1], [THUMB_OFF, colors.primary]),
    transform: [{ translateX: slide.value * 20 }],
  }))
  return (
    <Animated.View style={[styles.track, track]}>
      <Animated.View style={[styles.thumb, thumb]} />
    </Animated.View>
  )
}
const TRACK_OFF = white(0.06)
const TRACK_ON = primary(0.22)
const TRACK_BORDER_OFF = white(0.12)
const TRACK_BORDER_ON = primary(0.45)
const THUMB_OFF = mutedFg(0.7)

/** The web’s `BarbellIcon`: the plate calculator’s mark. */
export function BarbellIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M1.5 12h21" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Rect x={4} y={6} width={3} height={12} rx={1} stroke={color} strokeWidth={1.75} />
      <Rect x={17} y={6} width={3} height={12} rx={1} stroke={color} strokeWidth={1.75} />
      <Path d="M8.5 9.5v5M15.5 9.5v5" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  )
}

/** A turning loader (the web’s `Loader2` with `animate-spin`). */
export function Spinner({ size, color }: { size: number; color: string }) {
  const turn = useSharedValue(0)
  useEffect(() => {
    turn.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.linear }), -1)
  }, [turn])
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }))
  return (
    <Animated.View style={spin}>
      <LoaderCircle size={size} color={color} strokeWidth={2} />
    </Animated.View>
  )
}

/** The web’s `.status-dot`: the glowing "Live" marker. */
export function StatusDot() {
  const glow = useSharedValue(1)
  useEffect(() => {
    glow.value = withRepeat(
      withSequence(
        withTiming(0.55, { duration: 1250, easing: Easing.inOut(Easing.quad) }),
        withTiming(1, { duration: 1250, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
    )
  }, [glow])
  const pulse = useAnimatedStyle(() => ({ opacity: glow.value }))
  return <Animated.View style={[styles.dot, pulse]} />
}

/** One row of a sheet’s menu (the web’s `sheetRowClass`). */
export function SheetRow({
  icon,
  label,
  value,
  color = colors.foreground,
  last = false,
  onPress,
}: {
  icon: ReactNode
  label: string
  value?: string | null
  color?: string
  last?: boolean
  onPress: () => void
}) {
  return (
    <Press onPress={onPress} pressedScale={1} pressedOpacity={0.7} style={[styles.sheetRow, last ? styles.sheetRowLast : null]}>
      {icon}
      <T size={ui(15)} w="medium" c={color} style={styles.sheetRowLabel} numberOfLines={1}>
        {label}
      </T>
      {value ? (
        <T size={ui(13)} tabular c={mutedFg(0.55)} numberOfLines={1} style={styles.sheetRowValue}>
          {value}
        </T>
      ) : null}
    </Press>
  )
}

/** A dialog footer button: the web’s `Button` at size lg in its outline, destructive and glass variants. */
export function DialogButton({
  children,
  variant,
  onPress,
  disabled,
}: {
  children: ReactNode
  variant: "outline" | "destructive" | "glass"
  onPress: () => void
  disabled?: boolean
}) {
  const surface: ViewStyle =
    variant === "outline"
      ? { borderColor: white(0.15), backgroundColor: white(0.03) }
      : variant === "destructive"
        ? { borderColor: alpha(colors.destructive, 0.25), backgroundColor: alpha(colors.destructive, 0.1) }
        : ctaSurface
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback={false}
      style={[styles.dialogButton, surface, disabled ? styles.disabled : null]}
    >
      {children}
    </Press>
  )
}

/** A text field inside a dialog (the web’s `Input`), with room for a leading icon. */
export function AwInput({ leading, style, ...rest }: TextInputProps & { leading?: ReactNode }) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.field, focused ? styles.fieldFocused : null, style]}>
      {leading}
      <TextInput
        placeholderTextColor={mutedFg(0.6)}
        selectionColor={colors.primary}
        keyboardAppearance="dark"
        maxFontSizeMultiplier={1.25}
        {...rest}
        onFocus={(event) => {
          setFocused(true)
          rest.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          rest.onBlur?.(event)
        }}
        style={styles.fieldInput}
      />
    </View>
  )
}

function useOverlay(open: boolean, closeMs: number) {
  // Stays mounted through the closing animation.
  const [lingering, setLingering] = useState(false)
  const progress = useSharedValue(0)
  useEffect(() => {
    if (open) {
      setLingering(true)
      progress.value = withTiming(1, { duration: 340, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      return
    }
    progress.value = withTiming(0, { duration: closeMs, easing: Easing.bezier(0.4, 0, 1, 1), reduceMotion: ReduceMotion.System })
    const timer = setTimeout(() => setLingering(false), closeMs + 30)
    return () => clearTimeout(timer)
  }, [open, closeMs, progress])
  return { rendered: open || lingering, progress }
}

/**
 * Bottom sheet inside the live workout. Drag the handle down to dismiss, or tap the dimmed area.
 */
export function AwSheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const { rendered, progress } = useOverlay(open, 240)
  const drag = useSharedValue(0)
  const [height, setHeight] = useState(0)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (open) drag.value = 0
  }, [open, drag])

  const [handlers] = useState(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          drag.value = Math.max(0, gesture.dy)
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 90) {
            haptic("select")
            closeRef.current()
          } else {
            drag.value = withTiming(0, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
          }
        },
        onPanResponderTerminate: () => {
          drag.value = withTiming(0, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
        },
      }).panHandlers,
  )

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }))
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * (height || 900) + drag.value }],
  }))

  if (!rendered) return null
  return (
    <View style={styles.overlay} pointerEvents={open ? "auto" : "none"} accessibilityViewIsModal>
      <Animated.View style={[styles.backdrop, backdrop]}>
        <Pressable style={styles.fill} onPress={onClose} accessibilityLabel={`Close ${title}`} accessibilityRole="button" />
      </Animated.View>
      <Animated.View
        style={[styles.sheet, { paddingBottom: Math.max(rem(1), insets.bottom) }, sheet]}
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      >
        <View style={styles.sheetHead} {...handlers}>
          <View style={styles.grabber} />
          <T size={rem(1.125)} w="semibold" accessibilityRole="header" style={styles.sheetTitle}>
            {title}
          </T>
          {description ? (
            <T size={px(12)} c={mutedFg(0.65)} style={styles.sheetDescription}>
              {description}
            </T>
          ) : null}
        </View>
        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
      </Animated.View>
    </View>
  )
}

/**
 * A centred dialog over the live workout (the web's `Dialog`): confirmations, the plate calculator and the
 * pickers. `fill` gives it the picker's fixed height; otherwise it is as tall as its content.
 */
export function AwDialog({
  open,
  onClose,
  children,
  label,
  fill = false,
  closeButton = false,
  dismissable = true,
  maxWidth = rem(32),
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  /** What the dialog is, for screen readers. */
  label: string
  fill?: boolean
  closeButton?: boolean
  /** False while an action is in flight. */
  dismissable?: boolean
  maxWidth?: number
}) {
  const insets = useSafeAreaInsets()
  const { rendered, progress } = useOverlay(open, 180)
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value }))
  const panel = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.96 + progress.value * 0.04 }],
  }))
  if (!rendered) return null
  return (
    <View style={styles.overlay} pointerEvents={open ? "auto" : "none"} accessibilityViewIsModal>
      <Animated.View style={[styles.backdrop, backdrop]}>
        <Pressable
          style={styles.fill}
          onPress={dismissable ? onClose : undefined}
          accessibilityLabel={`Close ${label}`}
          accessibilityRole="button"
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.dialogFrame, { paddingTop: Math.max(sp(2), insets.top), paddingBottom: Math.max(sp(2), insets.bottom) }]}
        pointerEvents="box-none"
      >
        <Animated.View
          accessibilityLabel={label}
          style={[styles.dialog, { maxWidth }, fill ? styles.dialogFill : null, panel]}
        >
          {children}
          {closeButton ? (
            <Press onPress={onClose} accessibilityLabel="Close" style={styles.dialogClose} hitSlop={8}>
              <X size={sp(4)} color={mutedFg(0.9)} strokeWidth={2} />
            </Press>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: radius.full,
    backgroundColor: accents.training,
    boxShadow: `0 0 12px ${alpha(accents.training, 0.55)}`,
  },
  sheetRow: {
    minHeight: sp(14),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3.5),
    paddingVertical: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  sheetRowLast: { borderBottomWidth: 0 },
  sheetRowLabel: { flex: 1 },
  sheetRowValue: { maxWidth: "45%" },
  dialogButton: {
    flex: 1,
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
  },
  disabled: { opacity: 0.5 },
  field: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.input,
    backgroundColor: white(0.02),
    paddingHorizontal: sp(3),
  },
  fieldFocused: { borderColor: primary(0.5) },
  fieldInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    padding: 0,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    color: colors.foreground,
  },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(2), borderRadius: radius["2xl"] },
  track: { width: 46, height: 26, borderRadius: radius.full, borderWidth: 1, padding: 2, justifyContent: "center" },
  thumb: { width: 20, height: 20, borderRadius: radius.full },
  overlay: { ...absoluteFill, zIndex: 40, justifyContent: "flex-end" },
  backdrop: { ...absoluteFill, backgroundColor: "rgba(0, 0, 0, 0.7)" },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: rem(1.9),
    borderTopRightRadius: rem(1.9),
    borderTopWidth: 1,
    borderColor: white(0.09),
    backgroundColor: SHEET,
    boxShadow: "0 -24px 70px rgba(0, 0, 0, 0.65)",
  },
  sheetHead: { paddingHorizontal: sp(5), paddingTop: sp(2.5), paddingBottom: sp(3) },
  grabber: { alignSelf: "center", width: sp(10), height: sp(1), borderRadius: radius.full, backgroundColor: white(0.2) },
  sheetTitle: { marginTop: sp(4), lineHeight: rem(1.75), letterSpacing: rem(1.125) * -0.025 },
  sheetDescription: { marginTop: sp(0.5), lineHeight: px(12) * 1.375 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { paddingHorizontal: sp(5), paddingBottom: sp(2) },
  sheetFooter: { paddingHorizontal: sp(5), paddingTop: sp(3) },
  dialogFrame: { ...absoluteFill, alignItems: "center", justifyContent: "center", paddingHorizontal: sp(2) },
  dialog: {
    width: "100%",
    maxHeight: "94%",
    overflow: "hidden",
    borderRadius: radius["3xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: SHEET,
    boxShadow: "0 30px 90px rgba(0, 0, 0, 0.72)",
  },
  dialogFill: { height: "88%" },
  dialogClose: {
    position: "absolute",
    top: sp(3),
    right: sp(3),
    width: sp(9),
    height: sp(9),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
})
