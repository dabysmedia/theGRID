import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, TextInput, View, type LayoutChangeEvent, type TextInputProps } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import { colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { enter, exit, timing } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/**
 * A labelled text input. For numbers pass `keyboardType="decimal-pad"` (or
 * "number-pad") so the right keyboard comes up; `unit` shows after the value.
 */
export function Field({
  label,
  unit,
  error,
  style,
  ...input
}: TextInputProps & {
  label: string
  /** Shown at the right edge of the input ("oz", "lbs"). */
  unit?: string
  /** Validation message shown under the input. */
  error?: string
}) {
  return (
    <View style={styles.field}>
      <T v="hudLabel">{label}</T>
      <View style={[styles.inputWrap, error ? styles.inputError : null]}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={mutedFg(0.5)}
          selectionColor={colors.primary}
          keyboardAppearance="dark"
          {...input}
          style={[styles.input, style]}
        />
        {unit ? (
          <T size={px(12)} w="medium" c={colors.mutedForeground}>
            {unit}
          </T>
        ) : null}
      </View>
      {error ? (
        <Animated.View entering={enter.fade} exiting={exit.fade}>
          <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
            {error}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

/**
 * A row of mutually exclusive options (the web app's pill toggles / tabs).
 *
 *   <Segmented value={mode} onChange={setMode} options={[{ value: "day", label: "Day" }, …]} color={accents.sleep} />
 */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  color = colors.primary,
}: {
  value: V
  onChange: (value: V) => void
  options: Array<{ value: V; label: string; icon?: ReactNode }>
  color?: string
}) {
  // The selected tint is one plate that glides to the chosen option.
  const [slots, setSlots] = useState<Record<string, { x: number; width: number }>>({})
  const x = useSharedValue(0)
  const width = useSharedValue(0)
  const slot = slots[value]
  useEffect(() => {
    if (!slot) return
    const first = width.value === 0
    x.value = first ? slot.x : withTiming(slot.x, timing.glide)
    width.value = first ? slot.width : withTiming(slot.width, timing.glide)
  }, [slot, x, width])
  const plate = useAnimatedStyle(() => ({ width: width.value, transform: [{ translateX: x.value }], opacity: width.value > 0 ? 1 : 0 }))
  const measure = (key: string) => (event: LayoutChangeEvent) => {
    const { x: left, width: w } = event.nativeEvent.layout
    setSlots((previous) => {
      const was = previous[key]
      if (was && Math.abs(was.x - left) < 0.5 && Math.abs(was.width - w) < 0.5) return previous
      return { ...previous, [key]: { x: left, width: w } }
    })
  }

  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      <Animated.View
        pointerEvents="none"
        style={[styles.segmentPlate, { backgroundColor: wash(color, 16), borderColor: wash(color, 38) }, plate]}
      />
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Press
            key={option.value}
            onPress={() => onChange(option.value)}
            onLayout={measure(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            style={styles.segment}
          >
            {option.icon}
            <T size={px(12)} w={selected ? "semibold" : "medium"} c={selected ? colors.foreground : colors.mutedForeground}>
              {option.label}
            </T>
          </Press>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: sp(1.5) },
  inputWrap: {
    minHeight: sp(12),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  inputError: { borderColor: colors.destructive },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: sp(2.5),
    color: colors.foreground,
    fontFamily: fontFamily.medium,
    fontSize: rem(1),
  },
  segmented: {
    flexDirection: "row",
    gap: sp(1),
    padding: sp(1),
    borderRadius: rem(0.875),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
  },
  segmentPlate: {
    position: "absolute",
    left: 0,
    top: sp(1),
    bottom: sp(1),
    borderRadius: rem(0.625),
    borderWidth: 1,
  },
  segment: {
    flex: 1,
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(2),
    borderRadius: rem(0.625),
    borderWidth: 1,
    borderColor: "transparent",
  },
})
