/**
 * Form pieces the two Protocol sheets share: the readout card at the top, a
 * labelled block and a plain text box. Ports of the matching markup in
 * LogPeptideInjectionDialog.tsx and LogPeptideDailyDialog.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useState, type ReactNode } from "react"
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native"

import { VIOLET } from "~/features/hub/areas/protocol/palette"
import { SLATE_400 } from "~/features/hub/areas/water/palette"
import { alpha, colors, mutedFg, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T, fontFamily } from "~/ui/Text"

/** The card at the top of a sheet that reads back what is about to be saved. */
export function ReadoutCard({
  label,
  value,
  unit,
  note,
  children,
}: {
  label: string
  value: string
  unit: string
  note?: string | null
  /** Drawn above the label (the vial). */
  children?: ReactNode
}) {
  return (
    <View style={styles.card}>
      <LinearGradient colors={[white(0.04), "rgba(255, 255, 255, 0)", alpha(SLATE_400, 0.08)]} style={absoluteFill} />
      {children}
      <T v="xs" w="medium" c={colors.mutedForeground}>
        {label}
      </T>
      <T size={rem(3)} w="semibold" tabular style={styles.value} accessibilityLabel={`${label} ${value} ${unit}`}>
        {value}
      </T>
      <T v="hudUnit" style={styles.unit}>
        {unit}
      </T>
      {note ? (
        <T v="xs" c={colors.mutedForeground} style={styles.note}>
          {note}
        </T>
      ) : null}
    </View>
  )
}

/** A label over its control. */
export function FormBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <T v="xs" w="medium" c={colors.mutedForeground}>
        {label}
      </T>
      {children}
    </View>
  )
}

/** A one-line text box; pass `accessibilityLabel`. */
export function TextBox(props: TextInputProps) {
  const [focused, setFocused] = useState(false)
  return (
    <TextInput
      placeholderTextColor={mutedFg(0.55)}
      selectionColor={VIOLET.s300}
      keyboardAppearance="dark"
      returnKeyType="done"
      {...props}
      onFocus={(event) => {
        setFocused(true)
        props.onFocus?.(event)
      }}
      onBlur={(event) => {
        setFocused(false)
        props.onBlur?.(event)
      }}
      style={[styles.input, focused && styles.inputFocused, props.style]}
    />
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
  },
  value: { marginTop: sp(1), lineHeight: rem(3), letterSpacing: rem(3) * -0.025 },
  unit: { marginTop: sp(1) },
  note: { marginTop: sp(3), textAlign: "center" },
  block: { gap: sp(2) },
  input: {
    height: sp(11),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3),
    paddingVertical: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(0.875),
  },
  inputFocused: { borderColor: alpha(VIOLET.s300, 0.4) },
})
