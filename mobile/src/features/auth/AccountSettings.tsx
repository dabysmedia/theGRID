/**
 * Settings → Account (only while accounts are on): the email this profile signs in with, a new
 * password, linking Sign in with Apple (while it is on, on an iPhone), signing out on every device,
 * and deleting the account (an account whose only way in is Apple confirms with Apple, and the
 * deletion revokes the link with Apple too). A profile without an account
 * yet is offered "Secure your account" here, and can still be deleted (with its PIN): App Review
 * wants deletion inside the app for everyone who can sign in.
 */
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication"
import { KeyRound, Link2Off, LogOut, ShieldCheck, Trash2 } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { changePassword, deleteAccount, linkApple, logoutEverywhere, unlinkApple } from "~/api/auth"
import { useAccountStatus, useReloadAccount } from "~/features/auth/account"
import { appleProof, useAppleSignInAvailable } from "~/features/auth/apple"
import { authMessage } from "~/features/auth/errors"
import { FIELD_PROPS, digits } from "~/features/auth/fields"
import { SecureAccountSheet } from "~/features/auth/SecureAccountSheet"
import { Reveal } from "~/features/profile/motion"
import { BlockTitle, Hairline, Note, Small, confirmAction, tones } from "~/features/settings/parts"
import { useSession, useUser } from "~/session/SessionContext"
import { colors, radius, sp, wash } from "~/theme"
import { Button } from "~/ui/Button"
import { Field } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"

export function AccountSettings() {
  const user = useUser()
  const { status, loading, failed } = useAccountStatus()
  const [secureOpen, setSecureOpen] = useState(false)
  const account = status?.account ?? null
  const appleReady = useAppleSignInAvailable()
  const appleOn = (status?.flags.appleLogin ?? false) && appleReady
  const deleteProof = deleteProofFor(account)

  return (
    <View style={styles.stack}>
      {loading ? (
        <Small>Loading your account…</Small>
      ) : failed ? (
        <Note kind="err">Couldn&apos;t load your account. Check your connection and open Settings again.</Note>
      ) : account ? (
        <View style={styles.group}>
          <T v="xs" w="medium" c={colors.mutedForeground}>
            Signed in as
          </T>
          <T v="base" w="semibold" selectable>
            {account.email ?? "Sign in with Apple"}
          </T>
          {account.email && account.emailVerified ? <Small c={tones.emerald}>Email confirmed</Small> : null}
        </View>
      ) : status ? (
        <View style={styles.group}>
          <T v="sm" style={styles.lead}>
            {user.name} has no account yet. It still opens with its PIN.
          </T>
          <Small leading="relaxed">
            Add an email and password so only you can sign in, before PIN sign-in goes away.
          </Small>
          <View style={styles.actions}>
            <Button icon={ShieldCheck} onPress={() => setSecureOpen(true)}>
              Secure your account
            </Button>
          </View>
        </View>
      ) : null}

      {account?.hasPassword ? (
        <>
          <Hairline />
          <ChangePassword />
        </>
      ) : null}

      {account && (appleOn || account.hasApple) ? (
        <>
          <Hairline />
          <AppleLink linked={account.hasApple} canLink={appleOn} />
        </>
      ) : null}

      {status ? (
        <>
          <Hairline />
          <SignOutEverywhere />
          <Hairline />
          <DeleteAccount proof={deleteProof} />
        </>
      ) : null}

      <SecureAccountSheet open={secureOpen} onClose={() => setSecureOpen(false)} />
    </View>
  )
}

function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState("")

  async function save() {
    if (busy) return
    setBusy(true)
    setError("")
    setDone("")
    try {
      await changePassword(current, next)
      haptic("success")
      setCurrent("")
      setNext("")
      setOpen(false)
      setDone("Password changed. Every other device was signed out; this one stays in.")
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.group}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <BlockTitle>Password</BlockTitle>
          <Small leading="snug">Changing it signs you out on every other device.</Small>
        </View>
        {!open ? (
          <Button
            variant="outline"
            size="sm"
            icon={KeyRound}
            onPress={() => {
              setDone("")
              setOpen(true)
            }}
          >
            Change
          </Button>
        ) : null}
      </View>
      <Reveal open={open} gap={sp(3)}>
        <View style={styles.form}>
          <Field
            label="Current password"
            {...FIELD_PROPS.password}
            value={current}
            onChangeText={setCurrent}
            editable={!busy}
          />
          <Field label="New password" {...FIELD_PROPS.newPassword} value={next} onChangeText={setNext} editable={!busy} />
          <Small>At least 8 characters. Not your email or name.</Small>
          {error ? <Note kind="err">{error}</Note> : null}
          <View style={styles.actions}>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setOpen(false)
                setCurrent("")
                setNext("")
                setError("")
              }}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button size="sm" onPress={() => void save()} loading={busy} disabled={!current || !next}>
              Save password
            </Button>
          </View>
        </View>
      </Reveal>
      {done ? <Note kind="ok">{done}</Note> : null}
    </View>
  )
}

function AppleLink({ linked, canLink }: { linked: boolean; canLink: boolean }) {
  const reloadAccount = useReloadAccount()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState("")

  async function link() {
    if (busy) return
    setBusy(true)
    setError("")
    setDone("")
    try {
      const proof = await appleProof()
      if (!proof) return
      await linkApple(proof)
      haptic("success")
      setDone("Apple is linked. You can sign in with Apple from now on.")
      await reloadAccount()
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function unlink() {
    const sure = await confirmAction({
      title: "Unlink Apple?",
      message: "You can't sign in with Apple until you link it again. theGRID is removed from your Apple ID's apps too.",
      confirmLabel: "Unlink",
    })
    if (!sure) return
    setBusy(true)
    setError("")
    setDone("")
    try {
      await unlinkApple()
      haptic("success")
      setDone("Apple is unlinked.")
      await reloadAccount()
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.group}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <BlockTitle>Sign in with Apple</BlockTitle>
          <Small leading="snug">
            {linked
              ? "Linked: you can sign in with your Apple ID."
              : "Link your Apple ID to sign in with it. Hide My Email works too; your account keeps its email."}
          </Small>
        </View>
        {linked ? (
          <Button variant="outline" size="sm" icon={Link2Off} onPress={() => void unlink()} loading={busy}>
            Unlink
          </Button>
        ) : null}
      </View>
      {!linked && canLink ? (
        <AppleAuthenticationButton
          buttonType={AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={radius.xl}
          style={styles.appleButton}
          onPress={() => void link()}
        />
      ) : null}
      {error ? <Note kind="err">{error}</Note> : null}
      {done ? <Note kind="ok">{done}</Note> : null}
    </View>
  )
}

function SignOutEverywhere() {
  const user = useUser()
  const { forget } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function run() {
    const sure = await confirmAction({
      title: "Sign out everywhere?",
      message: `${user.name} is signed out on every device, this one included.`,
      confirmLabel: "Sign out everywhere",
    })
    if (!sure) return
    setBusy(true)
    setError("")
    try {
      await logoutEverywhere()
      haptic("success")
      forget()
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
      setBusy(false)
    }
  }

  return (
    <View style={styles.group}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <BlockTitle>Sign out everywhere</BlockTitle>
          <Small leading="snug">For a lost phone or a shared one: every session ends, this one too.</Small>
        </View>
        <Button variant="outline" size="sm" icon={LogOut} onPress={() => void run()} loading={busy}>
          Sign out
        </Button>
      </View>
      {error ? <Note kind="err">{error}</Note> : null}
    </View>
  )
}

export type DeleteProof = "password" | "apple" | "pin"

/** How deleting proves it's you: the password, Apple for an account with only Apple, the PIN without an account. */
export function deleteProofFor(account: { hasPassword: boolean; hasApple: boolean } | null): DeleteProof {
  return !account ? "pin" : account.hasPassword ? "password" : account.hasApple ? "apple" : "password"
}

/** Delete account, with its warning and the proof it asks for. Settings → Account and the profile's foot both show it. */
export function DeleteAccount({ proof }: { proof: DeleteProof }) {
  const withPassword = proof === "password"
  const withApple = proof === "apple"
  const user = useUser()
  const { forget } = useSession()
  const [open, setOpen] = useState(false)
  const [secret, setSecret] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function run() {
    if (busy || (!withApple && !secret)) return
    const sure = await confirmAction({
      title: `Delete ${user.name}?`,
      message: "Everything in this profile is deleted now, for good. This can't be undone.",
      confirmLabel: "Delete for good",
    })
    if (!sure) return
    setBusy(true)
    setError("")
    try {
      if (withApple) {
        // Apple's sheet once more proves it's you; the deletion then revokes the link with Apple.
        const apple = await appleProof()
        if (!apple) {
          setBusy(false)
          return
        }
        await deleteAccount({ identityToken: apple.identityToken, nonce: apple.nonce })
      } else {
        await deleteAccount(withPassword ? { password: secret } : { pin: secret })
      }
      haptic("success")
      // Gone: back to the start screen.
      forget()
    } catch (caught) {
      haptic("error")
      setError(authMessage(caught))
      setBusy(false)
    }
  }

  return (
    <View style={styles.group}>
      <View style={styles.titleRow}>
        <View style={styles.grow}>
          <BlockTitle>Delete account</BlockTitle>
          <Small leading="snug">Deletes {user.name} and all of its data.</Small>
        </View>
        {!open ? (
          <Button variant="outline" size="sm" icon={Trash2} color={colors.destructive} onPress={() => setOpen(true)}>
            Delete
          </Button>
        ) : null}
      </View>
      <Reveal open={open} gap={sp(3)}>
        <View style={[styles.form, styles.danger]}>
          <T v="sm" w="semibold" c={colors.destructive}>
            This can&apos;t be undone
          </T>
          <Small leading="relaxed" c={colors.foreground}>
            {user.name} is deleted right away with everything in it: food, weight, workouts, sleep, habits, journal
            entries and photos, connections{proof !== "pin" ? " and the account itself" : ""}. Your crew will no longer
            see you, and nothing can be recovered.
          </Small>
          {withApple ? (
            <Small leading="relaxed" c={colors.foreground}>
              Apple asks you to confirm it&apos;s you, then theGRID is removed from your Apple ID too.
            </Small>
          ) : (
            <Field
              label={withPassword ? "Enter your password to confirm" : `Enter ${user.name}'s PIN to confirm`}
              {...(withPassword ? FIELD_PROPS.password : FIELD_PROPS.pin)}
              value={secret}
              onChangeText={(value) => setSecret(withPassword ? value : digits(value))}
              editable={!busy}
            />
          )}
          {error ? <Note kind="err">{error}</Note> : null}
          <View style={styles.actions}>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setOpen(false)
                setSecret("")
                setError("")
              }}
              disabled={busy}
            >
              Keep my account
            </Button>
            <Button
              variant="solid"
              color={colors.destructive}
              size="sm"
              icon={Trash2}
              onPress={() => void run()}
              loading={busy}
              disabled={!withApple && !secret}
            >
              {withApple ? "Confirm with Apple" : "Delete for good"}
            </Button>
          </View>
        </View>
      </Reveal>
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: sp(4) },
  group: { gap: sp(1.5) },
  lead: { lineHeight: sp(5) },
  grow: { flex: 1, minWidth: 0, gap: sp(0.5) },
  titleRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  form: { gap: sp(3) },
  actions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: sp(2), marginTop: sp(1) },
  /** Apple's own button, a regular button's height. */
  appleButton: { height: sp(11), width: "100%", marginTop: sp(1.5) },
  danger: {
    padding: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: wash(colors.destructive, 30),
    backgroundColor: wash(colors.destructive, 6),
  },
})
