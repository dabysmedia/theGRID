/**
 * What each account field is to iOS: the keyboard, autofill (Passwords, the emailed code from
 * Mail) and capitalisation. One table, so every screen that asks for an email or a new
 * password asks the same way.
 */
import { Eye, EyeOff } from "lucide-react-native"
import { forwardRef, useState, type ComponentRef } from "react"
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native"

import { startStyles as styles } from "~/features/auth/startStyles"
import { colors, ui } from "~/theme"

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

/** A labelled field on the start screen. Password fields get an eye to show what was typed. */
export const StartField = forwardRef<ComponentRef<typeof TextInput>, StartFieldProps>(function StartField(
  { label, kind, invalid, onChangeText, ...input },
  ref,
) {
  const secret = kind === "password" || kind === "newPassword"
  const [shown, setShown] = useState(false)
  const numeric = kind === "code" || kind === "pin"
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.textInputWrap, invalid ? styles.textInputInvalid : null]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.mutedForeground}
          selectionColor={colors.primary}
          keyboardAppearance="dark"
          {...FIELD_PROPS[kind]}
          {...input}
          secureTextEntry={secret ? !shown : FIELD_PROPS[kind].secureTextEntry}
          onChangeText={(text) => onChangeText?.(numeric ? digits(text) : text)}
          style={[styles.textInput, kind === "code" || kind === "pin" ? styles.codeInput : null]}
        />
        {secret ? (
          <Pressable
            onPress={() => setShown((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={shown ? "Hide password" : "Show password"}
            style={styles.reveal}
          >
            {shown ? (
              <EyeOff size={ui(18)} color={colors.mutedForeground} strokeWidth={2} />
            ) : (
              <Eye size={ui(18)} color={colors.mutedForeground} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  )
})
