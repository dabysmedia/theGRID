/**
 * What each account field is to iOS: the keyboard, autofill (Passwords, the emailed code from
 * Mail) and capitalisation. One table, so every screen that asks for an email or a new
 * password asks the same way.
 */
import { Eye, EyeOff, Lock, Mail, Ticket, UserRound, type LucideIcon } from "lucide-react-native"
import { forwardRef, useState, type ComponentRef } from "react"
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps, type TextStyle } from "react-native"

import { colors, mutedFg, radius, rem, sp, tint, ui, wash, white } from "~/theme"
import { T, fontFamily } from "~/ui/Text"

export type FieldKind = "email" | "password" | "newPassword" | "code" | "name" | "claimCode" | "pin"

/** The input props for each kind of field. */
export const FIELD_PROPS: Record<FieldKind, TextInputProps> = {
  email: {
    keyboardType: "email-address",
    textContentType: "emailAddress",
    autoComplete: "email",
    autoCapitalize: "none",
    autoCorrect: false,
    spellCheck: false,
    maxLength: 254,
  },
  password: {
    textContentType: "password",
    autoComplete: "current-password",
    autoCapitalize: "none",
    autoCorrect: false,
    spellCheck: false,
    secureTextEntry: true,
    maxLength: 128,
  },
  newPassword: {
    textContentType: "newPassword",
    autoComplete: "new-password",
    // What iOS's strong-password suggestion must meet: the server's own rule.
    passwordRules: "minlength: 8; maxlength: 128;",
    autoCapitalize: "none",
    autoCorrect: false,
    spellCheck: false,
    secureTextEntry: true,
    maxLength: 128,
  },
  code: {
    keyboardType: "number-pad",
    textContentType: "oneTimeCode",
    autoComplete: "one-time-code",
    maxLength: 6,
  },
  name: {
    textContentType: "name",
    autoComplete: "name",
    autoCapitalize: "words",
    autoCorrect: false,
    maxLength: 40,
  },
  claimCode: {
    autoCapitalize: "characters",
    autoCorrect: false,
    spellCheck: false,
    autoComplete: "off",
    textContentType: "none",
    maxLength: 16,
  },
  pin: {
    keyboardType: "number-pad",
    secureTextEntry: true,
    textContentType: "none",
    autoComplete: "off",
    maxLength: 8,
  },
}

/** Digits only (codes and PINs). */
export const digits = (value: string) => value.replace(/\D/g, "")

type StartFieldProps = Omit<TextInputProps, "style"> & {
  label: string
  kind: FieldKind
  invalid?: boolean
}

/** The glyph in front of each kind of field; the codes and the PIN are centred and go without. */
const FIELD_ICON: Partial<Record<FieldKind, LucideIcon>> = {
  email: Mail,
  password: Lock,
  newPassword: Lock,
  name: UserRound,
  claimCode: Ticket,
}

/**
 * A labelled field on the start screen, drawn the way the hub's sheets draw theirs (a HUD label
 * over a glass input), with its glyph in front and a yellow ring while it has the cursor.
 * Password fields get an eye to show what was typed.
 */
export const StartField = forwardRef<ComponentRef<typeof TextInput>, StartFieldProps>(function StartField(
  { label, kind, invalid, onChangeText, onFocus, onBlur, ...input },
  ref,
) {
  const secret = kind === "password" || kind === "newPassword"
  const [shown, setShown] = useState(false)
  const [focused, setFocused] = useState(false)
  const numeric = kind === "code" || kind === "pin"
  const Icon = FIELD_ICON[kind]
  const glyph = focused ? tint(colors.primary, 72) : mutedFg(0.75)
  return (
    <View style={fieldStyles.field}>
      <T v="hudLabel">{label}</T>
      <View style={[fieldStyles.wrap, focused ? fieldStyles.wrapFocused : null, invalid ? fieldStyles.wrapInvalid : null]}>
        {Icon ? <Icon size={ui(17)} color={glyph} strokeWidth={2} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={mutedFg(0.5)}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          keyboardAppearance="dark"
          {...FIELD_PROPS[kind]}
          {...input}
          secureTextEntry={secret ? !shown : FIELD_PROPS[kind].secureTextEntry}
          onChangeText={(text) => onChangeText?.(numeric ? digits(text) : text)}
          onFocus={(event) => {
            setFocused(true)
            onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            onBlur?.(event)
          }}
          style={[fieldStyles.input, numeric ? fieldStyles.code : null]}
        />
        {secret ? (
          <Pressable
            onPress={() => setShown((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={shown ? "Hide password" : "Show password"}
            hitSlop={4}
            style={fieldStyles.reveal}
          >
            {shown ? (
              <EyeOff size={ui(18)} color={mutedFg(0.85)} strokeWidth={2} />
            ) : (
              <Eye size={ui(18)} color={mutedFg(0.85)} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  )
})

/** The field look, also for the inputs the start screen lays out itself (the PIN). */
export const fieldStyles = StyleSheet.create({
  field: { gap: sp(1.5) },
  wrap: {
    minHeight: sp(12.5),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingLeft: sp(3.5),
    paddingRight: sp(1),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  wrapFocused: {
    borderColor: wash(colors.primary, 48),
    backgroundColor: wash(colors.primary, 5),
    boxShadow: `0 0 0 3px ${wash(colors.primary, 10)}`,
  },
  wrapInvalid: { borderColor: wash(colors.destructive, 70) },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: sp(12),
    paddingVertical: sp(2.5),
    paddingRight: sp(2.5),
    color: colors.foreground,
    fontFamily: fontFamily.medium,
    fontSize: rem(1),
    // The browser build draws its own focus box ("outline-style: auto", which ignores a width);
    // the ring on the wrap is the focus here. React Native's types know no "none"; the web does.
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as unknown as TextStyle) : null),
  },
  /** The 6-digit code and the PIN: large, spaced out and centred. */
  code: {
    fontFamily: fontFamily.semibold,
    fontSize: rem(1.5),
    letterSpacing: rem(1.5) * 0.4,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  reveal: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
})
