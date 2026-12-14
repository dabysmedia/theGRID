/**
 * Signing in with an account, on the start screen: email + password, a forgotten password
 * (emailed code + new password), "I have a claim code" (a personal code from Carlos that hands
 * over a crew profile), and, while sign-up is open, creating an account (name first, then
 * email and password, then the emailed code).
 *
 * Shown under the picker's "Sign in with email" while both ways in are open, and as the whole
 * start screen once the picker is off. Every refusal shows the server's own sentence.
 *
 * Signing in sets the session cookie; the profile is then read back through it, which takes the
 * app to the hub (and a brand-new profile from sign-up into plan setup, which opens on its own).
 */
import { useRef, useState, type ComponentRef } from "react"
import { ActivityIndicator, Pressable, Text, View, type TextInput } from "react-native"

import {
  forgotPassword,
  login,
  resetPassword,
  startClaimWithCode,
  startSignup,
  verifyCode,
} from "~/api/auth"
import { swappingSessionCookie } from "~/api/client"
import { authCode, authMessage } from "~/features/auth/errors"
import { StartField } from "~/features/auth/fields"
import { startStyles as styles } from "~/features/auth/startStyles"
import { useAuthConfig } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { colors } from "~/theme"

type Mode = "signIn" | "forgot" | "reset" | "claim" | "signupName" | "signup" | "verify"

/** A code is on its way: what it finishes, and how to ask for another. */
type Pending = {
  purpose: "claim" | "signup"
  email: string
  /** The profile a claim code hands over (from the server). */
  profileName?: string
  resend: () => Promise<unknown>
  /** The form to go back to for a different email. */
  from: Mode
}

type InputRef = ComponentRef<typeof TextInput>

const PASSWORD_HINT = "At least 8 characters. Not your email or name."

export function AccountStart({
  signInOnly,
  note,
  onBack,
}: {
  /** The picker is off: this is the whole start screen. */
  signInOnly: boolean
  /** A line above the form ("This profile now signs in with email."). */
  note?: string | null
  /** Back to the picker (while it is on). */
  onBack?: () => void
}) {
  const { completeSignIn } = useSession()
  const { flags, reload } = useAuthConfig()

  const [mode, setMode] = useState<Mode>("signIn")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const [claimCode, setClaimCode] = useState("")
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState("")
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [info, setInfo] = useState("")
  const [busy, setBusy] = useState(false)
  const [lineNote, setLineNote] = useState(note ?? "")

  const passwordRef = useRef<InputRef>(null)
  const secondRef = useRef<InputRef>(null)
  const thirdRef = useRef<InputRef>(null)

  function go(next: Mode) {
    setMode(next)
    setError("")
    setErrorCode(null)
    setInfo("")
    setLineNote("")
    if (next === "verify" || next === "reset") setCode("")
  }

  /** Runs one request; a refusal shows its sentence, and accounts switched off reloads the way in. */
  async function attempt(step: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError("")
    setErrorCode(null)
    try {
      await step()
    } catch (caught) {
      setError(authMessage(caught))
      const codeOf = authCode(caught)
      setErrorCode(codeOf)
      if (codeOf === "accounts-off" || codeOf === "signup-off") void reload()
    } finally {
      setBusy(false)
    }
  }

  const signIn = () =>
    attempt(async () => {
      await login(email.trim(), password)
      await completeSignIn()
    })

  const sendReset = () =>
    attempt(async () => {
      const answer = await forgotPassword(email.trim())
      go("reset")
      setInfo(answer.message || "If an account uses that email, a code is on its way.")
    })

  const finishReset = () =>
    attempt(async () => {
      await swappingSessionCookie(() => resetPassword(email.trim(), code, newPassword))
      await completeSignIn()
    })

  const resendReset = () =>
    attempt(async () => {
      const answer = await forgotPassword(email.trim())
      setInfo(answer.message || "If an account uses that email, a new code is on its way.")
    })

  const startClaim = () =>
    attempt(async () => {
      const typedCode = claimCode.trim()
      const address = email.trim()
      const chosen = newPassword
      const answer = await startClaimWithCode(typedCode, address, chosen)
      setPending({
        purpose: "claim",
        email: address,
        profileName: answer.profileName,
        resend: () => startClaimWithCode(typedCode, address, chosen),
        from: "claim",
      })
      go("verify")
    })

  const nameNext = () => {
    if (!name.trim()) {
      setError("Enter your name.")
      return
    }
    go("signup")
  }

  const startSignUp = () =>
    attempt(async () => {
      const chosenName = name.trim()
      const address = email.trim()
      const chosen = newPassword
      await startSignup(chosenName, address, chosen)
      setPending({
        purpose: "signup",
        email: address,
        resend: () => startSignup(chosenName, address, chosen),
        from: "signup",
      })
      go("verify")
    })

  const confirmCode = () =>
    attempt(async () => {
      if (!pending) return
      await swappingSessionCookie(() => verifyCode(pending.email, code))
      // A new profile from sign-up opens plan setup on its own once the hub is up.
      await completeSignIn()
    })

  const resendCode = () =>
    attempt(async () => {
      if (!pending) return
      await pending.resend()
      setCode("")
      setInfo("A new code is on its way. Only the newest one works.")
    })

  const errorLine =
    error !== "" ? (
      <Text style={styles.error} accessibilityRole="alert">
        {error}
      </Text>
    ) : null
  const infoLine = info !== "" ? <Text style={styles.notice}>{info}</Text> : null

  function primary(label: string, busyLabel: string, onPress: () => void, disabled = false) {
    return (
      <Pressable
        style={[styles.button, (busy || disabled) && styles.buttonBusy]}
        onPress={onPress}
        disabled={busy || disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || disabled, busy }}
      >
        {busy ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color={colors.primaryForeground} />
            <Text style={styles.buttonText}>{busyLabel}</Text>
          </View>
        ) : (
          <Text style={styles.buttonText}>{label}</Text>
        )}
      </Pressable>
    )
  }

  function link(label: string, onPress: () => void) {
    return (
      <Pressable style={styles.link} onPress={onPress} disabled={busy} accessibilityRole="button">
        <Text style={styles.linkText}>{label}</Text>
      </Pressable>
    )
  }

  const subtitle =
    mode === "signIn"
      ? signInOnly
        ? "Sign in to your account"
        : "Sign in with email"
      : mode === "signupName" || mode === "signup"
        ? "Create your account"
        : null

  return (
    <>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

      {mode === "signIn" && (
        <View style={styles.card}>
          {lineNote !== "" ? <Text style={styles.notice}>{lineNote}</Text> : null}
          <StartField
            label="Email"
            kind="email"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
            // Opened from the picker: straight to typing. As the whole start screen, the keyboard waits for a tap.
            autoFocus={!signInOnly}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <StartField
            ref={passwordRef}
            label="Password"
            kind="password"
            value={password}
            onChangeText={setPassword}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => void signIn()}
          />
          {errorLine}
          {primary("Sign in", "Signing in…", () => void signIn(), !email.trim() || !password)}
          <View style={styles.links}>
            {link("Forgot password?", () => go("forgot"))}
            <View style={styles.divider} />
            {link("I have a claim code", () => go("claim"))}
            {flags.publicSignup ? link("New here? Create an account", () => go("signupName")) : null}
            {!signInOnly && onBack ? link("Back to profiles", onBack) : null}
          </View>
        </View>
      )}

      {mode === "forgot" && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Reset your password
          </Text>
          <Text style={styles.bodyMuted}>
            Enter the email you sign in with. We&apos;ll send a 6-digit code to set a new password.
          </Text>
          <StartField
            label="Email"
            kind="email"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
            autoFocus
            returnKeyType="send"
            onSubmitEditing={() => void sendReset()}
          />
          {errorLine}
          {primary("Send code", "Sending…", () => void sendReset(), !email.trim())}
          {link("Back to sign in", () => go("signIn"))}
        </View>
      )}

      {mode === "reset" && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Set a new password
          </Text>
          {infoLine}
          <Text style={styles.bodyMuted}>
            Enter the 6-digit code from the email to {email.trim()} and choose a new password. Every other device will be
            signed out.
          </Text>
          <StartField
            label="6-digit code"
            kind="code"
            value={code}
            onChangeText={setCode}
            editable={!busy}
            autoFocus
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => secondRef.current?.focus()}
          />
          <StartField
            ref={secondRef}
            label="New password"
            kind="newPassword"
            value={newPassword}
            onChangeText={setNewPassword}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => void finishReset()}
          />
          <Text style={styles.detail}>{PASSWORD_HINT}</Text>
          {errorLine}
          {primary("Set password and sign in", "Saving…", () => void finishReset(), code.length !== 6 || !newPassword)}
          <View style={styles.links}>
            {link("Send a new code", () => void resendReset())}
            {link("Back to sign in", () => go("signIn"))}
          </View>
        </View>
      )}

      {mode === "claim" && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Claim your profile
          </Text>
          <Text style={styles.bodyMuted}>
            Enter the personal claim code Carlos gave you, then choose the email and password you&apos;ll sign in with.
          </Text>
          <StartField
            label="Claim code"
            kind="claimCode"
            placeholder="XXXXX-XXXXX"
            value={claimCode}
            onChangeText={setClaimCode}
            editable={!busy}
            autoFocus
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => secondRef.current?.focus()}
          />
          <StartField
            ref={secondRef}
            label="Email"
            kind="email"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => thirdRef.current?.focus()}
          />
          <StartField
            ref={thirdRef}
            label="New password"
            kind="newPassword"
            value={newPassword}
            onChangeText={setNewPassword}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => void startClaim()}
          />
          <Text style={styles.detail}>{PASSWORD_HINT}</Text>
          {errorLine}
          {primary("Continue", "Checking…", () => void startClaim(), !claimCode.trim() || !email.trim() || !newPassword)}
          {link("Back to sign in", () => go("signIn"))}
        </View>
      )}

      {mode === "signupName" && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            What&apos;s your name?
          </Text>
          <Text style={styles.bodyMuted}>It&apos;s what your crew sees. You can change it later.</Text>
          <StartField
            label="Name"
            kind="name"
            value={name}
            onChangeText={(value) => {
              setName(value)
              if (error) setError("")
            }}
            editable={!busy}
            autoFocus
            returnKeyType="next"
            onSubmitEditing={nameNext}
          />
          {errorLine}
          {primary("Continue", "Continue", nameNext, !name.trim())}
          {link("I already have an account", () => go("signIn"))}
        </View>
      )}

      {mode === "signup" && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Hi, {name.trim().split(/\s+/)[0]}.
          </Text>
          <Text style={styles.bodyMuted}>Choose the email and password you&apos;ll sign in with.</Text>
          <StartField
            label="Email"
            kind="email"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
            autoFocus
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => secondRef.current?.focus()}
          />
          <StartField
            ref={secondRef}
            label="Password"
            kind="newPassword"
            value={newPassword}
            onChangeText={setNewPassword}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => void startSignUp()}
          />
          <Text style={styles.detail}>{PASSWORD_HINT}</Text>
          {errorLine}
          {primary("Create account", "Sending code…", () => void startSignUp(), !email.trim() || !newPassword)}
          {link("Back", () => go("signupName"))}
        </View>
      )}

      {mode === "verify" && pending && (
        <View style={styles.card}>
          <Text style={styles.heading} accessibilityRole="header">
            Check your email
          </Text>
          {pending.profileName ? (
            <Text style={styles.notice}>
              Claiming <Text style={{ fontWeight: "700" }}>{pending.profileName}</Text>. Its data stays as it is; from now
              on it signs in with this email.
            </Text>
          ) : null}
          <Text style={styles.bodyMuted}>
            Enter the 6-digit code sent to {pending.email}. It works for 15 minutes.
          </Text>
          {infoLine}
          <StartField
            label="6-digit code"
            kind="code"
            value={code}
            onChangeText={setCode}
            editable={!busy}
            autoFocus
            returnKeyType="go"
            onSubmitEditing={() => void confirmCode()}
          />
          {errorLine}
          {primary(
            pending.purpose === "signup" ? "Create account" : "Confirm and sign in",
            "Checking…",
            () => void confirmCode(),
            code.length !== 6,
          )}
          <View style={styles.links}>
            {errorCode === "email-taken" || errorCode === "already-claimed"
              ? link("Sign in instead", () => go("signIn"))
              : link("Send a new code", () => void resendCode())}
            {link("Use a different email", () => go(pending.from))}
          </View>
        </View>
      )}
    </>
  )
}
