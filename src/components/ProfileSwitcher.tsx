"use client"

import { useState, useCallback, type FormEvent } from "react"
import { useUser, type UserProfile } from "@/context/UserContext"
import { Plus, Lock, Check, LogOut, UserCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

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
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, pin: fields.get("pin") }),
      })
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
    <form onSubmit={handleSubmit} className="glass min-h-0 overflow-y-auto rounded-xl p-4">
      <fieldset disabled={submitting} className="space-y-4">
        <legend className="font-medium">New profile</legend>
        <label className="block space-y-1.5">
          <span className="text-sm">Profile name</span>
          <Input name="name" autoComplete="off" maxLength={40} required autoFocus />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm">PIN (4–8 digits)</span>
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
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" variant="glass">{submitting ? "Creating…" : "Create profile"}</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  )
}

export function ProfileSwitcher() {
  const { user, users, switchUser, logout, refreshUsers } = useUser()
  const [pinPrompt, setPinPrompt] = useState<UserProfile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [creating, setCreating] = useState(false)

  const handleSelect = useCallback(
    async (u: UserProfile) => {
      if (u.id === user?.id) return
      setPinError("")
      setPin("")
      setPinPrompt(u)
    },
    [user]
  )

  const handleUnlock = useCallback(async () => {
    if (!pinPrompt) return
    try {
      const res = await fetch("/api/users/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: pinPrompt.id, pin }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        const refreshed = await refreshUsers()
        // refreshUsers restores the full private profile from the new session.
        if (!refreshed) switchUser(data.user)
        setPinPrompt(null)
        setPin("")
      } else {
        setPinError(data.error || "Wrong PIN")
      }
    } catch {
      setPinError("Network error")
    }
  }, [pinPrompt, pin, refreshUsers, switchUser])

  if (creating) return <CreateProfileForm onClose={() => setCreating(false)} />

  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
      <div className="flex shrink-0 items-center gap-3">
        <UserCircle className="h-4 w-4 text-muted-foreground/60" />
        <h2 className="flex-1 text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground/80">
          Profiles
        </h2>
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
      </div>

      <div className="min-h-0 space-y-2 overflow-y-auto p-1 empty:hidden">
        {users.map((u) => {
          const isActive = u.id === user?.id
          return (
            <button
              key={u.id}
              onClick={() => handleSelect(u)}
              className={cn(
                "glass w-full flex items-center gap-3 rounded-xl px-4 py-3 text-left transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150",
                isActive
                  ? "ring-1 ring-primary/40 bg-primary/5"
                  : "hover:bg-glass-highlight/30 press-scale"
              )}
            >
              <UserProfileAvatar user={u} />
              <span className="min-w-0 flex-1 break-words font-medium text-sm tracking-wide">{u.name}</span>
              {isActive && <Check className="h-4 w-4 text-primary" />}
            </button>
          )
        })}
      </div>

      {user ? (
        <button
          type="button"
          onClick={logout}
          className="glass-subtle w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/75 transition-colors hover:bg-glass-highlight/25 hover:text-foreground"
        >
          <LogOut className="size-3.5" aria-hidden />
          Lock {user.name}&apos;s profile
        </button>
      ) : null}

      {pinPrompt && (
        <div className="glass rounded-xl p-4 space-y-3 animate-fade-up">
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              Enter PIN for <strong>{pinPrompt.name}</strong>
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => { setPin(e.target.value); setPinError("") }}
              onKeyDown={(e) => e.key === "Enter" && handleUnlock()}
              placeholder="PIN"
              autoFocus
              className="min-w-0 flex-1 glass-subtle rounded-lg px-3 py-2 text-sm bg-transparent outline-none focus:ring-1 focus:ring-primary/40"
            />
            <button
              onClick={handleUnlock}
              className="glass rounded-lg px-4 py-2 text-sm font-medium hover:bg-glass-highlight/40 transition-colors"
            >
              Unlock
            </button>
            <button
              onClick={() => { setPinPrompt(null); setPin(""); setPinError("") }}
              className="glass-subtle rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Cancel
            </button>
          </div>
          {pinError && <p className="text-xs text-red-400">{pinError}</p>}
        </div>
      )}
    </div>
  )
}
