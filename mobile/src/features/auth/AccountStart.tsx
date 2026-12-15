/**
 * Signing in with an account, on the start screen: email + password, a forgotten password
 * (emailed code + new password), "I have a claim code" (a personal code from Carlos that hands
 * over a crew profile), and, while sign-up is open, creating an account (name first, then
 * email and password, then the emailed code).
 *
 * This is the start screen whenever accounts are on: the first thing anyone signed out sees, and
 * it names no one. While the PIN picker lasts, a pill at the foot ("Sign in with your PIN") opens
 * it. Every refusal shows the server's own sentence.
 *
 * With Sign in with Apple on (and on an iPhone), Apple's button sits under the form. It only finds
 * an account that linked its Apple ID in Settings; it never creates or merges one.
 *
 * Signing in sets the session cookie; the profile is then read back through it, which takes the
 * app to the hub (and a brand-new profile from sign-up into plan setup, which opens on its own).
 */
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication"
import { ChevronLeft, KeyRound, Ticket, UserPlus } from "lucide-react-native"
import { useRef, useState, type ComponentRef } from "react"
import { StyleSheet, View, type TextInput } from "react-native"

import {
  forgotPassword,
  login,
  loginWithApple,
  resetPassword,
  startClaimWithCode,
  startSignup,
  verifyCode,
} from "~/api/auth"
import { swappingSessionCookie } from "~/api/client"
import { appleProof, useAppleSignInAvailable } from "~/features/auth/apple"
import { authCode, authMessage } from "~/features/auth/errors"
import { StartField } from "~/features/auth/fields"
import { StartSpacer } from "~/features/auth/StartFrame"
import {
  StartCard,
  StartError,
  StartFooterButton,
  StartHeading,
  StartHint,
  StartLink,
  StartLinks,
  StartNotice,
  StartOption,
} from "~/features/auth/startKit"
import { useAuthConfig } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { radius, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { T } from "~/ui/Text"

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
  note,
  focusFirst = false,
  onUsePin,
}: {
  /** A line above the form ("Marcel signs in with email now."). */
  note?: string | null
  /** Put the cursor in the email field at once (sent here from the picker). As the first screen
   *  the keyboard waits for a tap, so the screen opens whole. */
  focusFirst?: boolean
  /** Opens the PIN picker, while it lasts: the pill at the foot of the sign-in form. */
  onUsePin?: () => void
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

  const appleReady = useAppleSignInAvailable()
  const showApple = flags.appleLogin && appleReady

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
      if (codeOf === "accounts-off" || codeOf === "signup-off" || codeOf === "apple-off") void reload()
    } finally {
      setBusy(false)
    }
  }

  const signIn = () =>
    attempt(async () => {
      await login(email.trim(), password)
      await completeSignIn()
    })

  const signInWithApple = () =>
    attempt(async () => {
      const proof = await appleProof()
      // Closed Apple's sheet: nothing happened.
      if (!proof) return
      await loginWithApple(proof)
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

  const errorLine = <StartError message={error} />
  const infoLine = info !== "" ? <StartNotice>{info}</StartNotice> : null

  function primary(label: string, busyLabel: string, onPress: () => void, disabled = false) {
    return (
      <Button
        size="lg"
        // Grey until the form can be sent, then the hub's yellow.
        variant={disabled ? "outline" : "tinted"}
        onPress={onPress}
        loading={busy}
        disabled={disabled}
        style={styles.primary}
      >
        {busy ? busyLabel : label}
      </Button>
    )
  }

  function link(label: string, onPress: () => void, tone: "muted" | "accent" = "muted") {
    return <StartLink label={label} onPress={onPress} disabled={busy} tone={tone} />
  }

  function back(label: string, onPress: () => void) {
    return <StartFooterButton label={label} onPress={onPress} disabled={busy} icon={ChevronLeft} />
  }

  return (
    <>
      {mode === "signIn" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Welcome back" title="Sign in" />
            {lineNote !== "" ? <StartNotice>{lineNote}</StartNotice> : null}
            <StartField
              label="Email"
              kind="email"
              placeholder="you@example.com"
              value={email}
              onChangeText={setEmail}
              editable={!busy}
              autoFocus={focusFirst}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <View style={styles.passwordBlock}>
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
              <StartLink label="Forgot password?" onPress={() => go("forgot")} disabled={busy} align="end" />
            </View>
            {errorLine}
            {primary("Sign in", "Signing in…", () => void signIn(), !email.trim() || !password)}
            {showApple ? (
              <AppleAuthenticationButton
                buttonType={AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={AppleAuthenticationButtonStyle.WHITE}
                cornerRadius={radius.xl}
                style={styles.apple}
                onPress={() => void signInWithApple()}
              />
            ) : null}
          </StartCard>
          <StartOption
            icon={Ticket}
            title="Have a claim code?"
            detail="Claim the profile you already have"
            onPress={() => go("claim")}
            disabled={busy}
          />
          {flags.publicSignup ? (
            <StartOption
              icon={UserPlus}
              title="New here?"
              detail="Create an account"
              onPress={() => go("signupName")}
              disabled={busy}
            />
          ) : null}
          <StartSpacer />
          {onUsePin ? (
            <StartFooterButton
              icon={KeyRound}
              label="Sign in with your PIN"
              chip="Legacy"
              accessibilityLabel="Sign in with your PIN, the old way in"
              onPress={onUsePin}
            />
          ) : null}
        </>
      )}

      {mode === "forgot" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Password" title="Reset your password">
              Enter the email you sign in with. We&apos;ll send a 6-digit code to set a new password.
            </StartHeading>
            <StartField
              label="Email"
              kind="email"
              placeholder="you@example.com"
              value={email}
              onChangeText={setEmail}
              editable={!busy}
              autoFocus
              returnKeyType="send"
              onSubmitEditing={() => void sendReset()}
            />
            {errorLine}
            {primary("Send code", "Sending…", () => void sendReset(), !email.trim())}
          </StartCard>
          <StartSpacer />
          {back("Back to sign in", () => go("signIn"))}
        </>
      )}

      {mode === "reset" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Password" title="Set a new password">
              Enter the 6-digit code from the email to {email.trim()} and choose a new password. Every other device
              will be signed out.
            </StartHeading>
            {infoLine}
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
            <StartHint>{PASSWORD_HINT}</StartHint>
            {errorLine}
            {primary("Set password and sign in", "Saving…", () => void finishReset(), code.length !== 6 || !newPassword)}
            <StartLinks>{link("Send a new code", () => void resendReset(), "accent")}</StartLinks>
          </StartCard>
          <StartSpacer />
          {back("Back to sign in", () => go("signIn"))}
        </>
      )}

      {mode === "claim" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Claim code" title="Claim your profile">
              Enter the personal claim code Carlos gave you, then choose the email and password you&apos;ll sign in
              with.
            </StartHeading>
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
              placeholder="you@example.com"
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
            <StartHint>{PASSWORD_HINT}</StartHint>
            {errorLine}
            {primary("Continue", "Checking…", () => void startClaim(), !claimCode.trim() || !email.trim() || !newPassword)}
          </StartCard>
          <StartSpacer />
          {back("Back to sign in", () => go("signIn"))}
        </>
      )}

      {mode === "signupName" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Create your account" title="What's your name?">
              It&apos;s what your crew sees. You can change it later.
            </StartHeading>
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
          </StartCard>
          <StartSpacer />
          {back("I already have an account", () => go("signIn"))}
        </>
      )}

      {mode === "signup" && (
        <>
          <StartCard>
            <StartHeading eyebrow="Create your account" title={`Hi, ${name.trim().split(/\s+/)[0]}.`}>
              Choose the email and password you&apos;ll sign in with.
            </StartHeading>
            <StartField
              label="Email"
              kind="email"
              placeholder="you@example.com"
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
            <StartHint>{PASSWORD_HINT}</StartHint>
            {errorLine}
            {primary("Create account", "Sending code…", () => void startSignUp(), !email.trim() || !newPassword)}
          </StartCard>
          <StartSpacer />
          {back("Back", () => go("signupName"))}
        </>
      )}

      {mode === "verify" && pending && (
        <>
          <StartCard>
            <StartHeading eyebrow={pending.purpose === "claim" ? "Claim code" : "Create your account"} title="Check your email">
              Enter the 6-digit code sent to {pending.email}. It works for 15 minutes.
            </StartHeading>
            {pending.profileName ? (
              <StartNotice>
                Claiming <T v="sm" w="semibold">{pending.profileName}</T>. Its data stays as it is; from now on it signs
                in with this email.
              </StartNotice>
            ) : null}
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
            <StartLinks>
              {errorCode === "email-taken" || errorCode === "already-claimed"
                ? link("Sign in instead", () => go("signIn"), "accent")
                : link("Send a new code", () => void resendCode(), "accent")}
            </StartLinks>
          </StartCard>
          <StartSpacer />
          {back("Use a different email", () => go(pending.from))}
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  primary: { marginTop: sp(1) },
  /** Apple's own button, the primary button's height. */
  apple: { height: sp(12), width: "100%" },
  /** "Forgot password?" tucks in under the password field. */
  passwordBlock: { gap: sp(0.5), marginBottom: -sp(2) },
})
