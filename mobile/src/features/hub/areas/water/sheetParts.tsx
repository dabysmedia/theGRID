/**
 * Controls the Water and Cardio tracker sheets share: today's readout with its
 * progress bar, the daily goal row that turns into an editor, and the amount
 * input with its add button. Ports of the matching blocks in the dialogs of
 * WaterTracker.tsx and CardioTracker.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import type { LucideIcon } from "lucide-react-native"
import { Check, Pencil } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { ActivityIndicator, StyleSheet, TextInput, View, type TextInputProps } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

import { GlideWidth, Settle } from "~/features/hub/areas/water/motion"
import type { TrackerTone } from "~/features/hub/areas/water/palette"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { easeOut, enter, exit, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T, fontFamily } from "~/ui/Text"

/** "TODAY 36 oz … 60 oz left" over the progress bar. */
export function TodayReadout({
  tone,
  value,
  unit,
  note,
  percent,
  size = "3xl",
}: {
  tone: TrackerTone
  value: string
  unit: string
  /** Right-hand line: what is left, or that the goal is met. */
  note: string
  percent: number
  size?: "3xl" | "4xl"
}) {
  // The bar sweeps in from the left once the sheet has arrived (the web's
  // `water-dialog-progress`: 620ms ease-out after 560ms), then glides to each new total.
  const reduced = useMotionReduced()
  const reveal = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    reveal.value = withDelay(560, withTiming(1, { duration: 620, easing: easeOut, reduceMotion: ReduceMotion.System }))
  }, [reveal])
  const revealStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + reveal.value * 0.55,
    transform: [{ scaleX: Math.max(0.001, reveal.value) }],
  }))
  const big = size === "4xl" ? rem(2.25) : rem(1.875)

  return (
    <View>
      <View style={styles.readoutRow}>
        <View>
          <T v="hudMicro" c={alpha(tone.s100, 0.55)}>
            Today
          </T>
          {/* A new total settles in (the web's `water-value-change` / `cardio-value-change`). */}
          <Settle value={value}>
            <T size={big} w="bold" tabular style={{ marginTop: sp(0.5), lineHeight: big * 1.15, letterSpacing: big * -0.025 }}>
              {value}
              <T v="sm" w="medium" c={colors.mutedForeground} style={{ letterSpacing: 0 }}>
                {" "}
                {unit}
              </T>
            </T>
          </Settle>
        </View>
        <T v="xs" c={colors.mutedForeground} tabular style={styles.readoutNote}>
          {note}
        </T>
      </View>
      <View
        style={styles.track}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
      >
        <Animated.View style={[styles.reveal, revealStyle]}>
          <GlideWidth percent={percent} style={styles.fill}>
            <LinearGradient
              colors={[tone.barFrom, tone.barTo]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </GlideWidth>
        </Animated.View>
      </View>
    </View>
  )
}

/** A number box with its unit at the right edge ("OZ", "MIN"). */
export function AmountInput({
  unit,
  tone,
  compact = false,
  ...input
}: TextInputProps & { unit: string; tone: TrackerTone; compact?: boolean }) {
  const [focused, setFocused] = useState(false)
  return (
    <View
      style={[
        styles.inputWrap,
        compact ? styles.inputCompact : styles.inputRegular,
        focused && { borderColor: alpha(tone.s300, 0.35) },
      ]}
    >
      <TextInput
        placeholderTextColor={mutedFg(0.45)}
        selectionColor={tone.s300}
        keyboardAppearance="dark"
        returnKeyType="done"
        {...input}
        onFocus={(event) => {
          setFocused(true)
          input.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          input.onBlur?.(event)
        }}
        style={[styles.input, compact && { fontFamily: fontFamily.semibold }]}
      />
      <T size={px(10)} c={colors.mutedForeground}>
        {unit}
      </T>
    </View>
  )
}

/** The filled square button beside an input (add, save). */
export function SquareSubmit({
  icon: Icon,
  tone,
  onPress,
  disabled,
  busy = false,
  label,
  compact = false,
}: {
  icon: LucideIcon
  tone: TrackerTone
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  label: string
  compact?: boolean
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled || busy}
      feedback="medium"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      hitSlop={compact ? 4 : 0}
      style={[styles.submit, compact ? styles.submitCompact : styles.submitRegular, { backgroundColor: tone.s400 }]}
    >
      {busy ? <ActivityIndicator size="small" color={tone.s950} /> : <Icon size={sp(4)} color={tone.s950} strokeWidth={2.2} />}
    </Press>
  )
}

/** The daily goal: a row that reads it, and on tap an editor in its place. */
export function GoalRow({
  tone,
  goalText,
  unit,
  initial,
  keyboardType,
  isValid,
  onSave,
  inputLabel,
  saveLabel,
}: {
  tone: TrackerTone
  /** "96 oz" */
  goalText: string
  /** "OZ" */
  unit: string
  /** What the editor starts with. */
  initial: string
  keyboardType: TextInputProps["keyboardType"]
  isValid: (value: number) => boolean
  /** Resolves true when saved; the editor closes. */
  onSave: (value: number) => Promise<boolean>
  inputLabel: string
  saveLabel: string
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  const amount = Number(text.replace(",", "."))
  const valid = text.trim() !== "" && Number.isFinite(amount) && isValid(amount)

  const save = async () => {
    if (!valid || busy) return
    setBusy(true)
    const ok = await onSave(amount)
    setBusy(false)
    if (ok) setEditing(false)
  }

  // The row and its editor give way to each other in place.
  return (
    <Swap swapKey={editing}>
      {editing ? (
        <View style={[styles.goalEditor, { borderColor: alpha(tone.s200, 0.1), backgroundColor: alpha(tone.s400, 0.04) }]}>
          <View style={styles.goalField}>
            <T v="hudMicro" c={alpha(tone.s100, 0.5)}>
              Daily goal
            </T>
            <AmountInput
              compact
              tone={tone}
              unit={unit}
              value={text}
              onChangeText={setText}
              keyboardType={keyboardType}
              autoFocus
              selectTextOnFocus
              onSubmitEditing={() => void save()}
              accessibilityLabel={inputLabel}
            />
          </View>
          <SquareSubmit compact icon={Check} tone={tone} onPress={() => void save()} disabled={!valid} busy={busy} label={saveLabel} />
        </View>
      ) : (
        <Press
          onPress={() => {
            setText(initial)
            setEditing(true)
          }}
          accessibilityLabel={`Daily goal ${goalText}. Edit`}
          hitSlop={{ top: 4, bottom: 4 }}
          style={styles.goalRow}
        >
          <T v="hudMicro" c={mutedFg(0.6)}>
            Daily goal
          </T>
          <View style={styles.goalValue}>
            <T v="xs" w="semibold" c={alpha(tone.s100, 0.8)} tabular>
              {goalText}
            </T>
            <Pencil size={sp(3)} color={alpha(tone.s200, 0.5)} strokeWidth={2} />
          </View>
        </Press>
      )}
    </Swap>
  )
}

/** A short line under a sheet's controls when a write failed. Fades in, and out when it is cleared. */
export function SheetError({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={enter.fade} exiting={exit.fade}>
      <T size={px(12)} c={colors.destructive} accessibilityRole="alert" style={styles.error}>
        {children}
      </T>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  readoutRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(3) },
  readoutNote: { paddingBottom: sp(1), textAlign: "right", flexShrink: 1 },
  track: { marginTop: sp(2), height: sp(1.5), borderRadius: 9999, backgroundColor: white(0.07), overflow: "hidden" },
  reveal: { height: "100%", transformOrigin: "left" },
  fill: { height: "100%", borderRadius: 9999, overflow: "hidden" },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3),
    borderWidth: 1,
    borderColor: white(0.09),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
  },
  inputRegular: { height: sp(11), borderRadius: rem(0.75) },
  inputCompact: { flex: 0, height: sp(9), borderRadius: rem(0.5), marginTop: sp(1) },
  input: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    padding: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(0.875),
    fontVariant: ["tabular-nums"],
  },
  submit: { alignItems: "center", justifyContent: "center" },
  submitRegular: { width: sp(11), height: sp(11), borderRadius: rem(0.75) },
  submitCompact: { width: sp(9), height: sp(9), borderRadius: rem(0.5), marginTop: sp(4) },
  goalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  goalValue: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  goalEditor: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    padding: sp(2),
  },
  goalField: { flex: 1, minWidth: 0 },
  error: { textAlign: "center" },
})
