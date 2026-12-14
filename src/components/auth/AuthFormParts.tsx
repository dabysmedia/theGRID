"use client"

import { useCallback, useId, type ComponentProps, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { useUser } from "@/context/UserContext"
import { cleanEmailCode, type SignedInUser } from "@/lib/account-client"
import { cn } from "@/lib/utils"

/** Labelled input in the style of the picker's "New profile" form. */
export function AuthField({
  label,
  hint,
  className,
  ...input
}: ComponentProps<typeof Input> & { label: string; hint?: ReactNode }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Input id={id} aria-describedby={hintId} {...input} />
      {hint && (
        <p id={hintId} className="text-[11px] leading-snug text-muted-foreground/80">
          {hint}
        </p>
      )}
    </div>
  )
}

/** 6-digit emailed code: digits only, one-time-code autofill. */
export function EmailCodeField({
  value,
  onChange,
  label = "6-digit code",
  autoFocus = true,
}: {
  value: string
  onChange: (code: string) => void
  label?: string
  autoFocus?: boolean
}) {
  return (
    <AuthField
      label={label}
      name="code"
      value={value}
      onChange={(e) => onChange(cleanEmailCode(e.target.value))}
      inputMode="numeric"
      autoComplete="one-time-code"
      // No maxLength: it would cut a pasted "123 456" short before the spaces are dropped.
      required
      autoFocus={autoFocus}
      className="[&_input]:tracking-[0.3em] [&_input]:tabular-nums"
    />
  )
}

export function AuthError({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="text-xs leading-snug text-destructive">
      {children}
    </p>
  )
}

/** A short note above a form ("This profile now signs in with email."). */
export function AuthNote({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "amber" }) {
  return (
    <p
      role="status"
      className={cn(
        "rounded-lg border px-3 py-2 text-xs leading-snug",
        tone === "amber"
          ? "border-amber-500/20 bg-amber-500/5 text-amber-200/90"
          : "border-white/10 bg-white/[0.03] text-muted-foreground",
      )}
    >
      {children}
    </p>
  )
}

/** Small text button under a form ("Forgot password?", "Resend code"). */
export function AuthLink({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex min-h-9 items-center rounded-md px-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50",
        className,
      )}
      {...props}
    />
  )
}

/**
 * After any sign-in (password, reset, claim): restore the full private profile from the new
 * session cookie, the way the picker's unlock does.
 */
export function useFinishSignIn() {
  const { refreshUsers, switchUser, refreshAccount } = useUser()
  return useCallback(
    async (signedIn: SignedInUser) => {
      const refreshed = await refreshUsers()
      if (!refreshed) switchUser(signedIn)
      // Same profile as before (a claim from its own session): the account changed under it.
      await refreshAccount()
    },
    [refreshUsers, switchUser, refreshAccount],
  )
}
