"use client"

import { useState, type FormEvent } from "react"
import { ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HubCollapse } from "@/components/hub/HubMotion"
import { IconChip } from "@/components/ui/icon-chip"
import { sectionDescriptionClass, sectionTitleClass } from "@/components/ui/styles"
import { useUser } from "@/context/UserContext"
import { authPost, PASSWORD_HINT, type SignInResponse } from "@/lib/account-client"
import { cn, glassPanelClass } from "@/lib/utils"
import {
  AuthError,
  AuthField,
  AuthLink,
  AuthNote,
  EmailCodeField,
  useFinishSignIn,
} from "@/components/auth/AuthFormParts"

type Step =
  | { name: "pin" }
  | { name: "needs-claim-code"; reason: string }
  | { name: "claim-code" }
  | { name: "verify"; via: "pin" | "claim-code"; profileName?: string }
  | { name: "done" }

/**
 * "Secure your account": a signed-in (PIN) profile adds an email and password. The PIN proves
 * it's them; profiles with a blank or obvious PIN need a claim code from Carlos instead. After
 * the emailed code, every other device is signed out and this one gets a fresh session.
 */
export function ClaimAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(40rem,90dvh)] w-[calc(100vw-2rem)] max-w-md sm:w-full">
        {/* The popup unmounts once closed, so the flow starts over next time. */}
        <ClaimAccountFlow onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ClaimAccountFlow({ onClose }: { onClose: () => void }) {
  const { user } = useUser()
  const finishSignIn = useFinishSignIn()
  const [step, setStep] = useState<Step>({ name: "pin" })
  const [pin, setPin] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [claimCode, setClaimCode] = useState("")
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)

  const go = (next: Step) => {
    setError("")
    setNotice("")
    setCode("")
    setStep(next)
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

  const startWithPin = (again = false) =>
    run(async () => {
      const res = await authPost("/api/auth/claim", { pin, email, password })
      if (!res.ok) {
        if (res.code === "needs-claim-code") return go({ name: "needs-claim-code", reason: res.error })
        return setError(res.error)
      }
      if (again) setNotice("We sent a new code. Only the newest one works.")
      else go({ name: "verify", via: "pin" })
    })

  const startWithClaimCode = (again = false) =>
    run(async () => {
      const res = await authPost<{ profileName: string }>("/api/auth/claim-code", { claimCode, email, password })
      if (!res.ok) return setError(res.error)
      if (again) setNotice("We sent a new code. Only the newest one works.")
      else go({ name: "verify", via: "claim-code", profileName: res.data.profileName })
    })

  const confirm = () =>
    run(async () => {
      const res = await authPost<SignInResponse>("/api/auth/verify", { email, code }, { signIn: true })
      if (!res.ok) return setError(res.error)
      // The server signed this profile out everywhere and gave this device a fresh cookie.
      await finishSignIn(res.data.user)
      setPassword("")
      setPin("")
      go({ name: "done" })
    })

  const submit = (action: () => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    action()
  }

  const emailAndPassword = (
    <>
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
      />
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
    </>
  )

  if (step.name === "done") {
    return (
      <div className="space-y-4">
        <DialogHeader>
          <DialogTitle className="text-lg tracking-tight">Your account is secured</DialogTitle>
          <DialogDescription className="text-xs">
            From now on, sign in with <strong className="font-semibold text-foreground">{email.trim()}</strong>{" "}
            and your password. Other devices this profile was open on have been signed out.
          </DialogDescription>
        </DialogHeader>
        <Button type="button" variant="glass" className="w-full" onClick={onClose}>
          Done
        </Button>
      </div>
    )
  }

  if (step.name === "needs-claim-code") {
    return (
      <div className="space-y-4">
        <DialogHeader>
          <DialogTitle className="text-lg tracking-tight">You need a claim code</DialogTitle>
          <DialogDescription className="text-xs">{step.reason}</DialogDescription>
        </DialogHeader>
        <AuthNote>
          Carlos can give you a personal claim code. It works once, for this profile. When you have it,
          enter it here or use &ldquo;I have a claim code&rdquo; on the sign-in screen.
        </AuthNote>
        <div className="flex gap-2">
          <Button type="button" variant="glass" className="flex-1" onClick={() => go({ name: "claim-code" })}>
            I have a claim code
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={submit(
        step.name === "pin"
          ? () => startWithPin()
          : step.name === "claim-code"
            ? () => startWithClaimCode()
            : confirm,
      )}
      className="min-w-0"
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {step.name === "pin" && (
          <>
            <DialogHeader>
              <DialogTitle className="text-lg tracking-tight">Secure your account</DialogTitle>
              <DialogDescription className="text-xs">
                Add an email and password to {user ? <strong className="font-semibold text-foreground">{user.name}</strong> : "this profile"}.
                You&apos;ll sign in with them from now on; your data stays as it is.
              </DialogDescription>
            </DialogHeader>
            <AuthField
              label="Your PIN"
              name="pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoComplete="current-password"
              maxLength={8}
              required
              autoFocus
              hint="The PIN you unlock this profile with, to prove it's you."
            />
            {emailAndPassword}
          </>
        )}
        {step.name === "claim-code" && (
          <>
            <DialogHeader>
              <DialogTitle className="text-lg tracking-tight">Use a claim code</DialogTitle>
              <DialogDescription className="text-xs">
                Enter the claim code from Carlos, then the email and password you&apos;ll sign in with.
              </DialogDescription>
            </DialogHeader>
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
            {emailAndPassword}
          </>
        )}
        {step.name === "verify" && (
          <>
            <DialogHeader>
              <DialogTitle className="text-lg tracking-tight">
                {step.profileName ? `Claiming ${step.profileName}` : "Check your email"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Enter the 6-digit code sent to {email.trim()}.
              </DialogDescription>
            </DialogHeader>
            <EmailCodeField value={code} onChange={setCode} />
          </>
        )}
        <AuthError>{error}</AuthError>
        {notice && <AuthNote>{notice}</AuthNote>}
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">
            {step.name === "verify"
              ? busy ? "Confirming…" : "Confirm"
              : busy ? "Sending…" : "Send code"}
          </Button>
          {step.name === "verify" ? (
            <Button type="button" variant="outline" onClick={() => go({ name: step.via === "pin" ? "pin" : "claim-code" })}>
              Back
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
          )}
        </div>
        {step.name === "verify" && (
          <AuthLink
            disabled={busy}
            onClick={() => (step.via === "pin" ? startWithPin(true) : startWithClaimCode(true))}
          >
            Resend code
          </AuthLink>
        )}
      </fieldset>
    </form>
  )
}

/**
 * Slim banner at the top of the profile panel while this profile can claim an account. It
 * folds away with `HubCollapse` (never unmounted), and the dialog lives outside the fold so it
 * stays open through the claim's last step, when the banner itself goes.
 */
export function ClaimAccountBanner({ className }: { className?: string }) {
  const { account, authConfig } = useUser()
  const [open, setOpen] = useState(false)
  if (!authConfig.accountLogin) return null
  const show = !!account?.canClaim

  return (
    <>
      {/* Folded, it also drops the gap a parent's space-y would leave under it. */}
      <HubCollapse open={show} className={cn(!show && "mb-0", className)}>
        <section
          aria-label="Secure your account"
          className={cn(glassPanelClass, "flex items-center gap-3 border-amber-300/20 p-3 sm:p-4")}
        >
          <IconChip icon={ShieldCheck} tone="amber" size="sm" />
          <div className="min-w-0 flex-1">
            <h3 className={cn(sectionTitleClass, "text-sm")}>Secure your account</h3>
            <p className={sectionDescriptionClass}>Add an email and password so only you can sign in.</p>
          </div>
          <Button type="button" variant="glass" size="sm" onClick={() => setOpen(true)} tabIndex={show ? undefined : -1}>
            Secure
          </Button>
        </section>
      </HubCollapse>
      <ClaimAccountDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
