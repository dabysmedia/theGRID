/**
 * "Secure your account": a crew profile, signed in with its PIN, gets an email and password.
 * The PIN is asked again (proof it's you, not someone handed an unlocked phone), the email gets
 * a 6-digit code, and confirming it creates the account. That signs the profile out on every
 * other device; this one gets a fresh session in the same answer and stays in.
 *
 * A PIN too easy to guess ("1234") can't prove anything, so the server asks for a personal claim
 * code from Carlos instead; the sheet then takes one in place of the PIN.
 */
import { ShieldCheck } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { startClaim, startClaimWithCode, verifyCode } from "~/api/auth"
import { swappingSessionCookie } from "~/api/client"
import { useReloadAccount } from "~/features/auth/account"
import { authCode, authMessage } from "~/features/auth/errors"
import { FIELD_PROPS, digits } from "~/features/auth/fields"
import { Note } from "~/features/settings/parts"
import { useSession, useUser } from "~/session/SessionContext"
import { colors, radius, sp, wash, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Field } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

type Step = "pin" | "claimCode" | "code" | "done"

const PASSWORD_HINT = "At least 8 characters. Not your email or name."

export function SecureAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useUser()
  const { completeSignIn } = useSession()
  const reloadAccount = useReloadAccount()

  const [step, setStep] = useState<Step>("pin")
  const [pin, setPin] = useState("")
  const [claimCode, setClaimCode] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [profileName, setProfileName] = useState("")
  const [error, setError] = useState("")
  const [needsClaimCode, setNeedsClaimCode] = useState(false)
  const [info, setInfo] = useState("")
  const [busy, setBusy] = useState(false)

  function reset() {
    setStep("pin")
    setPin("")
    setClaimCode("")
    setPassword("")
    setCode("")
    setProfileName("")
    setError("")
    setNeedsClaimCode(false)
    setInfo("")
  }

  function close() {
    if (busy) return
    onClose()
    // Cleared after the sheet has slid away (it keeps showing its last content meanwhile).
    setTimeout(reset, 400)
  }

  async function attempt(run: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      await run()
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
      if (authCode(caught) === "needs-claim-code") setNeedsClaimCode(true)
    } finally {
      setBusy(false)
    }
  }

  const sendWithPin = () =>
    attempt(async () => {
      await startClaim(pin, email.trim(), password)
      setProfileName("")
      setCode("")
      setInfo("")
      setStep("code")
    })

  const sendWithClaimCode = () =>
    attempt(async () => {
      const answer = await startClaimWithCode(claimCode.trim(), email.trim(), password)
      setProfileName(answer.profileName)
      setCode("")
      setInfo("")
      setStep("code")
    })

  const resend = () =>
    attempt(async () => {
      if (profileName) await startClaimWithCode(claimCode.trim(), email.trim(), password)
      else await startClaim(pin, email.trim(), password)
      setCode("")
      setInfo("A new code is on its way. Only the newest one works.")
    })

  const confirm = () =>
    attempt(async () => {
      // Every PIN session of this profile ends here, this device's too; the answer brings it a new one.
      await swappingSessionCookie(() => verifyCode(email.trim(), code))
      await completeSignIn()
      await reloadAccount()
      haptic("success")
      setStep("done")
    })

  const emailField = (
    <Field
      label="Email"
      {...FIELD_PROPS.email}
      value={email}
      onChangeText={setEmail}
      editable={!busy}
      placeholder="you@example.com"
    />
  )
  const passwordField = (
    <View style={styles.group}>
      <Field label="New password" {...FIELD_PROPS.newPassword} value={password} onChangeText={setPassword} editable={!busy} />
      <T v="xs" c={colors.mutedForeground}>
        {PASSWORD_HINT}
      </T>
    </View>
  )
  const errorNote = error ? <Note kind="err">{error}</Note> : null

  let body: React.ReactNode
  let footer: React.ReactNode
  if (step === "pin") {
    body = (
      <>
        <T v="sm" c={colors.mutedForeground} style={styles.lead}>
          Choose the email and password you&apos;ll sign in with from now on. Your data stays as it is. First, your PIN,
          to show it&apos;s you.
        </T>
        <Field
          label={`${user.name}'s PIN`}
          {...FIELD_PROPS.pin}
          value={pin}
          onChangeText={(value) => setPin(digits(value))}
          editable={!busy}
          autoFocus
        />
        {emailField}
        {passwordField}
        {errorNote}
        {needsClaimCode ? (
          <View style={styles.callout}>
            <T v="sm" w="semibold">
              You need a personal claim code
            </T>
            <T v="xs" c={colors.mutedForeground} style={styles.calloutText}>
              Ask Carlos for a claim code for {user.name}. It takes the place of the PIN here, once.
            </T>
            <Button
              variant="outline"
              size="sm"
              onPress={() => {
                setError("")
                setStep("claimCode")
              }}
            >
              I have a claim code
            </Button>
          </View>
        ) : null}
      </>
    )
    footer = (
      <Button variant="solid" onPress={() => void sendWithPin()} loading={busy} disabled={!pin || !email.trim() || !password}>
        Send code
      </Button>
    )
  } else if (step === "claimCode") {
    body = (
      <>
        <T v="sm" c={colors.mutedForeground} style={styles.lead}>
          Enter the claim code Carlos gave you, then the email and password you&apos;ll sign in with.
        </T>
        <Field
          label="Claim code"
          {...FIELD_PROPS.claimCode}
          placeholder="XXXXX-XXXXX"
          value={claimCode}
          onChangeText={setClaimCode}
          editable={!busy}
          autoFocus
        />
        {emailField}
        {passwordField}
        {errorNote}
        <Button variant="ghost" size="sm" onPress={() => setStep("pin")} disabled={busy}>
          Use my PIN instead
        </Button>
      </>
    )
    footer = (
      <Button
        variant="solid"
        onPress={() => void sendWithClaimCode()}
        loading={busy}
        disabled={!claimCode.trim() || !email.trim() || !password}
      >
        Send code
      </Button>
    )
  } else if (step === "code") {
    body = (
      <>
        {profileName ? (
          <View style={styles.callout}>
            <T v="sm">
              Claiming <T v="sm" w="semibold">{profileName}</T>.
            </T>
          </View>
        ) : null}
        <T v="sm" c={colors.mutedForeground} style={styles.lead}>
          Enter the 6-digit code sent to {email.trim()}. It works for 15 minutes.
        </T>
        <Field
          label="6-digit code"
          {...FIELD_PROPS.code}
          value={code}
          onChangeText={(value) => setCode(digits(value))}
          editable={!busy}
          autoFocus
        />
        {info ? <Note kind="primary">{info}</Note> : null}
        {errorNote}
        <View style={styles.row}>
          <Button variant="ghost" size="sm" onPress={() => void resend()} disabled={busy}>
            Send a new code
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              setError("")
              setInfo("")
              setStep(profileName ? "claimCode" : "pin")
            }}
            disabled={busy}
          >
            Use a different email
          </Button>
        </View>
      </>
    )
    footer = (
      <Button variant="solid" onPress={() => void confirm()} loading={busy} disabled={code.length !== 6}>
        Confirm
      </Button>
    )
  } else {
    body = (
      <View style={styles.done}>
        <View style={styles.doneIcon}>
          <ShieldCheck size={sp(7)} color={colors.positive} strokeWidth={2} />
        </View>
        <T v="lg" w="semibold" style={styles.center}>
          Your account is secured
        </T>
        <T v="sm" c={colors.mutedForeground} style={[styles.lead, styles.center]}>
          From now on, sign in with {email.trim()} and your password. Other devices that were in with the PIN have been
          signed out.
        </T>
      </View>
    )
    footer = (
      <Button variant="solid" onPress={close}>
        Done
      </Button>
    )
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Secure your account"
      subtitle={step === "done" ? undefined : "Sign in with email and a password"}
      accent={colors.primary}
      footer={footer}
    >
      <View style={styles.body}>{body}</View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { gap: sp(4) },
  group: { gap: sp(1.5) },
  lead: { lineHeight: sp(5) },
  row: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  callout: {
    gap: sp(2),
    padding: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: wash(colors.amber, 30),
    backgroundColor: wash(colors.amber, 8),
  },
  calloutText: { lineHeight: sp(4.5) },
  done: { alignItems: "center", gap: sp(3), paddingVertical: sp(6) },
  doneIcon: {
    width: sp(14),
    height: sp(14),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: wash(colors.positive, 35),
    backgroundColor: white(0.03),
  },
  center: { textAlign: "center" },
})
