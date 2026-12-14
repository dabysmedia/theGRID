"use client"

import { useState, useCallback, type FormEvent } from "react"
import { useUser, type UserProfile } from "@/context/UserContext"
import { Plus, Lock, Check, LogOut, Mail, UserCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { changeSession } from "@/lib/api-fetch"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { AccountSignIn } from "@/components/auth/AccountSignIn"
import {
  sectionDescriptionClass,
  surfaceCardClass,
  surfaceCardInteractiveClass,
  surfaceCardSelectedClass,
} from "@/components/ui/styles"

export function UserProfileAvatar({
  user,
  size = "md",
  /** `color`: initial on `avatarColor` (e.g. journal). `glass`: yellow glass (profiles). */
  noPhotoStyle = "glass",
}: {
  user: Pick<UserProfile, "name" | "avatarColor" | "avatarUrl">
  size?: "sm" | "md" | "lg" | "xl"
  noPhotoStyle?: "glass" | "color"
}) {
  const sizeClass =
    size === "xl"
      ? "w-20 h-20 text-3xl"
      : size === "lg"
        ? "w-14 h-14 text-xl"
        : size === "md"
          ? "w-10 h-10 text-base"
          : "w-8 h-8 text-sm"

  // A missing or broken stored file falls back to the initial instead of an empty circle.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const hasPhoto = Boolean(user.avatarUrl) && failedUrl !== user.avatarUrl
  const colorLetter = !hasPhoto && noPhotoStyle === "color"

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold",
        hasPhoto ? "ring-2 ring-amber-400/35 ring-offset-2 ring-offset-background" : colorLetter ? "text-white" : "pfp-glass-yellow",
        sizeClass
      )}
      style={colorLetter ? { backgroundColor: user.avatarColor } : undefined}
    >
      {hasPhoto ? (
        <img
          src={user.avatarUrl!}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedUrl(user.avatarUrl ?? null)}
        />
      ) : (
        <span aria-hidden className="relative z-[1] font-semibold tracking-tight">
          {user.name.charAt(0).toUpperCase()}
        </span>
      )}
    </div>
  )
}

function CreateProfileForm({ onClose }: { onClose: () => void }) {
  const { refreshUsers, switchUser } = useUser()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get("name") ?? "").trim()
    if (!name) {
      setError("Enter a name for this profile.")
      return
    }

    setError("")
    setSubmitting(true)
    try {
      // Signs the new profile in: run as a session change, so 401s from before it can't sign it out.
      const res = await changeSession(() =>
        fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, pin: fields.get("pin") }),
        }),
      )
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || "Could not create profile.")
        return
      }
      await refreshUsers()
      switchUser(data)
      onClose()
    } catch {
      setError("Could not reach the server. Try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className={cn(surfaceCardClass, "min-h-0 overflow-y-auto p-4")}>
      <fieldset disabled={submitting} className="space-y-4">
        <legend className="sr-only">New profile</legend>
        <SectionHeading icon={Plus} title="New profile" description="Pick a name and a PIN to lock it with." />
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Profile name</span>
          <Input name="name" autoComplete="off" maxLength={40} required autoFocus />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">PIN (4–8 digits)</span>
          <Input
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            pattern="[0-9]{4,8}"
            maxLength={8}
            required
          />
        </label>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" variant="glass" className="flex-1">{submitting ? "Creating…" : "Create profile"}</Button>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  )
}

/** After the switch-over: no picker. Signed out, the sign-in screen; signed in, sign out. */
function SignInOnly() {
  const { user, logout } = useUser()
  if (!user) return <AccountSignIn />
  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className={cn(surfaceCardClass, "flex items-center gap-3 px-3.5 py-3")}>
        <UserProfileAvatar user={user} />
        <span className="min-w-0 flex-1 break-words text-sm font-semibold text-foreground">{user.name}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
          <Check className="size-3" aria-hidden />
          Signed in
        </span>
      </div>
      <Button type="button" variant="outline" onClick={logout} className="w-full shrink-0 text-muted-foreground">
        <LogOut className="size-3.5" aria-hidden />
        Sign out of this device
      </Button>
    </div>
  )
}

export function ProfileSwitcher() {
  const { user, users, switchUser, logout, refreshUsers, loginMode } = useUser()
  const [pinPrompt, setPinPrompt] = useState<UserProfile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [creating, setCreating] = useState(false)
  // Transition only: email sign-in in place of the list, with why ("This profile now signs in with email.").
  const [emailSignIn, setEmailSignIn] = useState<{ note?: string } | null>(null)
  const transition = loginMode === "transition"

  const handleSelect = useCallback(
    async (u: UserProfile) => {
      if (u.id === user?.id) return
      setPinError("")
      setPin("")
      if (transition && u.claimed) {
        setPinPrompt(null)
        setEmailSignIn({ note: "This profile now signs in with email." })
        return
      }
      setPinPrompt(u)
    },
    [user, transition]
  )

  const handleUnlock = useCallback(async () => {
    if (!pinPrompt) return
    try {
      const res = await changeSession(() =>
        fetch("/api/users/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: pinPrompt.id, pin }),
        }),
      )
      const data = await res.json()
      if (res.ok && data.success) {
        const refreshed = await refreshUsers()
        // refreshUsers restores the full private profile from the new session.
        if (!refreshed) switchUser(data.user)
        setPinPrompt(null)
        setPin("")
      } else if (res.status === 409 && data.code === "claimed") {
        // Claimed since the list loaded: its PIN no longer opens it.
        setPinPrompt(null)
        setPin("")
        setEmailSignIn({ note: data.error || "This profile now signs in with email." })
        void refreshUsers()
      } else {
        setPinError(data.error || "Wrong PIN")
      }
    } catch {
      setPinError("Network error")
    }
  }, [pinPrompt, pin, refreshUsers, switchUser])

  if (loginMode === "signin") return <SignInOnly />
  if (emailSignIn) {
    return <AccountSignIn note={emailSignIn.note} onBack={() => setEmailSignIn(null)} />
  }
  if (creating) return <CreateProfileForm onClose={() => setCreating(false)} />

  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
      <SectionHeading
        icon={UserCircle}
        title="Profiles"
        description={`${users.length} on this device`}
        className="shrink-0"
        trailing={
        <Button
          variant="glass"
          size="sm"
          onClick={() => {
            setPinPrompt(null)
            setPin("")
            setCreating(true)
          }}
        >
          <Plus aria-hidden />
          Add profile
        </Button>
        }
      />

      <div className="min-h-0 space-y-2 overflow-y-auto p-1 empty:hidden">
        {users.map((u) => {
          const isActive = u.id === user?.id
          return (
            <button
              key={u.id}
              onClick={() => handleSelect(u)}
              type="button"
              aria-current={isActive ? "true" : undefined}
              className={cn(
                surfaceCardInteractiveClass,
                "flex w-full items-center gap-3 px-3.5 py-3 text-left",
                isActive && surfaceCardSelectedClass,
                pinPrompt?.id === u.id && "border-white/20 bg-white/[0.05]"
              )}
            >
              <UserProfileAvatar user={u} />
              <span className="min-w-0 flex-1 break-words text-sm font-semibold text-foreground">{u.name}</span>
              {isActive ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Check className="size-3" aria-hidden />
                  Active
                </span>
              ) : transition && u.claimed ? (
                <Mail role="img" className="size-3.5 text-muted-foreground/50" aria-label="Signs in with email" />
              ) : (
                <Lock className="size-3.5 text-muted-foreground/50" aria-hidden />
              )}
            </button>
          )
        })}
      </div>

      {transition && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setPinPrompt(null)
            setPin("")
            setEmailSignIn({})
          }}
          className="w-full shrink-0"
        >
          <Mail className="size-3.5" aria-hidden />
          Sign in with email
        </Button>
      )}

      {user ? (
        <Button type="button" variant="outline" onClick={logout} className="w-full shrink-0 text-muted-foreground">
          <LogOut className="size-3.5" aria-hidden />
          Lock {user.name}&apos;s profile
        </Button>
      ) : null}

      {pinPrompt && (
        <form
          className={cn(surfaceCardClass, "ui-view-enter shrink-0 space-y-3 p-4")}
          onSubmit={(e) => { e.preventDefault(); handleUnlock() }}
        >
          <div className="flex items-center gap-2">
            <Lock className="size-3.5 text-muted-foreground" aria-hidden />
            <span className={sectionDescriptionClass}>
              Enter PIN for <strong className="font-semibold text-foreground">{pinPrompt.name}</strong>
            </span>
          </div>
          <div className="flex gap-2">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => { setPin(e.target.value); setPinError("") }}
              placeholder="PIN"
              autoComplete="current-password"
              aria-label={`PIN for ${pinPrompt.name}`}
              aria-invalid={pinError ? true : undefined}
              autoFocus
              className="flex-1"
            />
            <Button type="submit" variant="glass" className="min-h-10 h-10 px-4 sm:h-10">
              Unlock
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-10 h-10 px-3 text-muted-foreground sm:h-10"
              onClick={() => { setPinPrompt(null); setPin(""); setPinError("") }}
            >
              Cancel
            </Button>
          </div>
          {pinError && <p role="alert" className="text-xs text-destructive">{pinError}</p>}
        </form>
      )}
    </div>
  )
}
