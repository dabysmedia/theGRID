"use client"

import { useState, type FormEvent } from "react"
import { KeyRound, LogOut, Mail, ShieldCheck, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Disclosure } from "@/components/ui/disclosure"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { surfaceCardClass } from "@/components/ui/styles"
import { useUser } from "@/context/UserContext"
import { authPost, PASSWORD_HINT } from "@/lib/account-client"
import { cn } from "@/lib/utils"
import { AuthError, AuthField, AuthNote } from "@/components/auth/AuthFormParts"
import { ClaimAccountDialog } from "@/components/auth/ClaimAccount"

/** The word typed to confirm deleting a profile. */
const DELETE_WORD = "DELETE"

/**
 * Profile → Account sign-in (only while accounts are on): the email this profile signs in
 * with, change password, sign out everywhere, delete account.
 */
export function AccountSettings() {
  const { user, account } = useUser()
  const [claimOpen, setClaimOpen] = useState(false)
  if (!user) return null

  if (!account) {
    return (
      <div role="status" aria-label="Loading account" className="space-y-3" aria-busy>
        <div className="skeleton h-14 rounded-xl" />
        <div className="skeleton h-10 rounded-xl" />
      </div>
    )
  }

  const info = account.account
  return (
    <div className="space-y-5">
      <SectionHeading
        icon={Mail}
        title="Email sign-in"
        description={
          info?.email ? (
            <>
              Signed in with <strong className="break-all font-semibold text-foreground">{info.email}</strong>
            </>
          ) : (
            "Not set up yet. This profile still unlocks with its PIN."
          )
        }
      />
      {account.canClaim && (
        <Button type="button" variant="glass" size="sm" onClick={() => setClaimOpen(true)}>
          <ShieldCheck aria-hidden />
          Secure your account
        </Button>
      )}
      {/* Outside the condition: the claim's last step shows after `canClaim` turns false. */}
      <ClaimAccountDialog open={claimOpen} onOpenChange={setClaimOpen} />

      {info?.hasPassword && (
        <>
          <div className="hud-divider" />
          <ChangePassword />
        </>
      )}

      <div className="hud-divider" />
      <SignOutEverywhere />

      <div className="hud-divider" />
      <DeleteAccount
        name={user.name}
        credential={info ? (info.hasPassword ? "password" : "apple") : "pin"}
      />
    </div>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError("")
    setDone(false)
    const res = await authPost("/api/auth/password/change", { currentPassword: current, password: next })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    setCurrent("")
    setNext("")
    setDone(true)
  }

  return (
    <Disclosure variant="inline" title={<span className="inline-flex items-center gap-1.5"><KeyRound className="size-3.5" aria-hidden />Change password</span>}>
      <form onSubmit={submit} className="space-y-3">
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="sr-only">Change password</legend>
          <AuthField
            label="Current password"
            name="currentPassword"
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            required
          />
          <AuthField
            label="New password"
            name="password"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            hint={PASSWORD_HINT}
          />
          <AuthError>{error}</AuthError>
          {done && <AuthNote>Password changed. Other devices were signed out; this one stays in.</AuthNote>}
          <Button type="submit" variant="glass" size="sm">
            {busy ? "Saving…" : "Change password"}
          </Button>
        </fieldset>
      </form>
    </Disclosure>
  )
}

function SignOutEverywhere() {
  const { logout } = useUser()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function signOutEverywhere() {
    if (busy) return
    setBusy(true)
    setError("")
    const res = await authPost("/api/auth/logout-all", {}, { changesSession: true })
    setBusy(false)
    if (!res.ok) return setError(res.error)
    // The server already ended this device's session too.
    logout()
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium text-foreground">Sign out everywhere</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Signs this profile out on every phone and browser, this one included.
        </p>
      </div>
      {confirming ? (
        <div className={cn(surfaceCardClass, "space-y-3 p-3")}>
          <p className="text-xs text-foreground">Sign out on every device now?</p>
          <AuthError>{error}</AuthError>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void signOutEverywhere()}>
              {busy ? "Signing out…" : "Sign out everywhere"}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setConfirming(false); setError("") }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(true)}>
          <LogOut aria-hidden />
          Sign out everywhere…
        </Button>
      )}
    </div>
  )
}

function DeleteAccount({ name, credential }: { name: string; credential: "password" | "pin" | "apple" }) {
  const { logout, refreshUsers } = useUser()
  const [confirming, setConfirming] = useState(false)
  const [secret, setSecret] = useState("")
  const [typed, setTyped] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const ready = typed.trim().toUpperCase() === DELETE_WORD && (credential === "apple" || secret.length > 0)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError("")
    const res = await authPost("/api/auth/delete", credential === "pin" ? { pin: secret } : { password: secret }, {
      changesSession: true,
    })
    if (!res.ok) {
      setBusy(false)
      return setError(res.error)
    }
    // Gone for good: back to the picker or the sign-in screen, without the deleted profile.
    logout()
    await refreshUsers()
  }

  const cancel = () => {
    setConfirming(false)
    setSecret("")
    setTyped("")
    setError("")
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium text-destructive">Delete account</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Deletes this profile and everything in it, right away and for good.
        </p>
      </div>
      {confirming ? (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-destructive/25 bg-destructive/[0.06] p-3">
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <legend className="sr-only">Delete account</legend>
            <p className="text-xs leading-relaxed text-foreground">
              This deletes <strong className="font-semibold">{name}</strong>{" "}
              and all of its workouts, meals, sleep, journal, photos and history, and removes it from your
              communities. It can&apos;t be undone.
            </p>
            {credential === "password" && (
              <AuthField
                label="Your password"
                name="password"
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                autoComplete="current-password"
                required
                autoFocus
              />
            )}
            {credential === "pin" && (
              <AuthField
                label="Your PIN"
                name="pin"
                type="password"
                inputMode="numeric"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                autoComplete="current-password"
                maxLength={8}
                required
                autoFocus
              />
            )}
            <AuthField
              label={`Type ${DELETE_WORD} to confirm`}
              name="confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
            <AuthError>{error}</AuthError>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="destructive" size="sm" disabled={!ready}>
                <Trash2 aria-hidden />
                {busy ? "Deleting…" : "Delete forever"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={cancel}>
                Cancel
              </Button>
            </div>
          </fieldset>
        </form>
      ) : (
        <Button type="button" variant="destructive" size="sm" onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden />
          Delete account…
        </Button>
      )}
    </div>
  )
}
