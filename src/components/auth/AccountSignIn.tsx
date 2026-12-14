"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import { ArrowLeft, KeyRound, LogIn, TicketCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { surfaceCardClass } from "@/components/ui/styles"
import { cn } from "@/lib/utils"
import {
  authPost,
  PASSWORD_HINT,
  type SignInResponse,
} from "@/lib/account-client"
import {
  AuthError,
  AuthField,
  AuthLink,
  AuthNote,
  EmailCodeField,
  useFinishSignIn,
} from "@/components/auth/AuthFormParts"

type View =
  | { name: "signin" }
  | { name: "forgot" }
  | { name: "reset"; message: string }
  | { name: "claim" }
  | { name: "claim-verify"; profileName: string }

/**
 * Email sign-in for the web: password, forgotten password (emailed code + new password) and a
 * claim code from Carlos. No sign-up and no Apple here; new people get the app.
 */
export function AccountSignIn({
  note,
  onBack,
  backLabel = "Back to profiles",
}: {
  /** Shown above the form, e.g. "This profile now signs in with email." */
  note?: string
  /** During the transition: back to the PIN picker. */
  onBack?: () => void
  backLabel?: string
}) {
  const finishSignIn = useFinishSignIn()
  const [view, setView] = useState<View>({ name: "signin" })
  // Shared across the flows, so an address typed once carries over.
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [claimCode, setClaimCode] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)

  const go = (next: View) => {
    setError("")
    setNotice("")
    setCode("")
    setView(next)
  }

  async function run(task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await task()
    } finally {
      setBusy(false)
    }
  }

  const signIn = () =>
    run(async () => {
      const res = await authPost<SignInResponse>("/api/auth/login", { email, password }, { signIn: true })
      if (!res.ok) return setError(res.error)
      setPassword("")
      await finishSignIn(res.data.user)
    })

  const sendResetCode = (again = false) =>
    run(async () => {
      const res = await authPost<{ message?: string }>("/api/auth/password/forgot", { email })
      if (!res.ok) return setError(res.error)
      const message = res.data.message || "If an account uses that email, a code is on its way."
      if (again) setNotice("We sent a new code. Only the newest one works.")
      else go({ name: "reset", message })
    })

  const resetPassword = () =>
    run(async () => {
      const res = await authPost<SignInResponse>("/api/auth/password/reset", { email, code, password }, { signIn: true })
      if (!res.ok) return setError(res.error)
      setPassword("")
      await finishSignIn(res.data.user)
    })

  const startClaim = (again = false) =>
    run(async () => {
      const res = await authPost<{ profileName: string }>("/api/auth/claim-code", { claimCode, email, password })
      if (!res.ok) return setError(res.error)
      if (again) setNotice("We sent a new code. Only the newest one works.")
      else go({ name: "claim-verify", profileName: res.data.profileName })
    })

  const confirmClaim = () =>
    run(async () => {
      const res = await authPost<SignInResponse>("/api/auth/verify", { email, code }, { signIn: true })
      if (!res.ok) return setError(res.error)
      setPassword("")
      await finishSignIn(res.data.user)
    })

  const submit = (action: () => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    action()
  }

  const emailField = (autoFocus: boolean) => (
    <AuthField
      label="Email"
      name="email"
      type="email"
      value={email}
      onChange={(e) => setEmail(e.target.value)}
      autoComplete="username"
      autoCapitalize="none"
      spellCheck={false}
      required
      autoFocus={autoFocus}
    />
  )

  const back = (to: View) => (
    <Button type="button" variant="outline" onClick={() => go(to)}>
      <ArrowLeft aria-hidden />
      Back
    </Button>
  )

  let body: ReactNode
  if (view.name === "signin") {
    body = (
      <form onSubmit={submit(signIn)} className="space-y-4">
        <SectionHeading icon={LogIn} title="Sign in" description="Use the email and password for your profile." />
        {note && <AuthNote tone="amber">{note}</AuthNote>}
        {emailField(true)}
        <AuthField
          label="Password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <AuthError>{error}</AuthError>
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          {onBack && (
            <Button type="button" variant="outline" onClick={onBack}>
              {backLabel}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <AuthLink onClick={() => go({ name: "forgot" })}>Forgot password?</AuthLink>
          <AuthLink onClick={() => go({ name: "claim" })}>I have a claim code</AuthLink>
        </div>
        <p className="border-t border-white/[0.07] pt-3 text-center text-xs text-muted-foreground">
          New here? Get the app.
        </p>
      </form>
    )
  } else if (view.name === "forgot") {
    body = (
      <form onSubmit={submit(() => sendResetCode())} className="space-y-4">
        <SectionHeading icon={KeyRound} title="Reset your password" description="We'll email you a 6-digit code." />
        {emailField(true)}
        <AuthError>{error}</AuthError>
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {busy ? "Sending…" : "Send code"}
          </Button>
          {back({ name: "signin" })}
        </div>
      </form>
    )
  } else if (view.name === "reset") {
    body = (
      <form onSubmit={submit(resetPassword)} className="space-y-4">
        <SectionHeading icon={KeyRound} title="Choose a new password" description={view.message} />
        <EmailCodeField value={code} onChange={setCode} />
        <AuthField
          label="New password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          hint={PASSWORD_HINT}
        />
        <AuthError>{error}</AuthError>
        {notice && <AuthNote>{notice}</AuthNote>}
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {busy ? "Saving…" : "Save and sign in"}
          </Button>
          {back({ name: "forgot" })}
        </div>
        <AuthLink disabled={busy} onClick={() => sendResetCode(true)}>
          Resend code
        </AuthLink>
      </form>
    )
  } else if (view.name === "claim") {
    body = (
      <form onSubmit={submit(() => startClaim())} className="space-y-4">
        <SectionHeading
          icon={TicketCheck}
          title="Use a claim code"
          description="Your claim code from Carlos sets up email sign-in for your profile. Your data stays as it is."
        />
        <AuthField
          label="Claim code"
          name="claimCode"
          value={claimCode}
          onChange={(e) => setClaimCode(e.target.value)}
          placeholder="XXXXX-XXXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          autoFocus
          className="[&_input]:uppercase [&_input]:tracking-wider"
        />
        {emailField(false)}
        <AuthField
          label="New password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          hint={PASSWORD_HINT}
        />
        <AuthError>{error}</AuthError>
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {busy ? "Checking…" : "Continue"}
          </Button>
          {back({ name: "signin" })}
        </div>
      </form>
    )
  } else {
    body = (
      <form onSubmit={submit(confirmClaim)} className="space-y-4">
        <SectionHeading
          icon={TicketCheck}
          title={`Claiming ${view.profileName}`}
          description={`Check ${email.trim()} for a 6-digit code and enter it here.`}
        />
        <EmailCodeField value={code} onChange={setCode} />
        <AuthError>{error}</AuthError>
        {notice && <AuthNote>{notice}</AuthNote>}
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {busy ? "Confirming…" : "Confirm and sign in"}
          </Button>
          {back({ name: "claim" })}
        </div>
        <AuthLink disabled={busy} onClick={() => startClaim(true)}>
          Resend code
        </AuthLink>
      </form>
    )
  }

  return (
    <div className={cn(surfaceCardClass, "min-h-0 overflow-y-auto p-4")}>
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">Sign in with email</legend>
        {body}
      </fieldset>
    </div>
  )
}
