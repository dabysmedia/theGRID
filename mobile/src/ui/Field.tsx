import type { ReactNode } from "react"
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native"

import { colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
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
        <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
          {error}
        </T>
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
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Press
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            style={[
              styles.segment,
              selected ? { backgroundColor: wash(color, 16), borderColor: wash(color, 38) } : null,
            ]}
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
