"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useUser } from "@/context/UserContext"
import { isAgentPublicPath } from "@/lib/agent/public-routes"
import { ProfileSwitcher, UserProfileAvatar } from "@/components/ProfileSwitcher"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { hubExpandHref } from "@/lib/hub-expand-deep-link"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { UserCircle } from "lucide-react"
import { cn } from "@/lib/utils"

interface ProfileDialogContextValue {
  openProfile: () => void
}

const ProfileDialogContext = createContext<ProfileDialogContextValue | null>(null)

export function useProfileDialog(): ProfileDialogContextValue {
  const ctx = useContext(ProfileDialogContext)
  if (!ctx) throw new Error("useProfileDialog must be used within ProfileDialogProvider")
  return ctx
}

export function ProfileDialogProvider({ children }: { children: ReactNode }) {
  const { user, loading, loginMode } = useUser()
  const signInOnly = loginMode === "signin"
  const pathname = usePathname()
  const agentPublic = isAgentPublicPath(pathname)
  const [open, setOpen] = useState(false)

  const openProfile = useCallback(() => setOpen(true), [])

  useEffect(() => {
    if (user) setOpen(false)
  }, [user])

  const value = useMemo(() => ({ openProfile }), [openProfile])

  return (
    <ProfileDialogContext value={value}>
      {children}
      <Dialog
        open={!agentPublic && (open || (!loading && !user))}
        onOpenChange={(next) => {
          if (!next && !user) return
          setOpen(next)
        }}
      >
        <DialogContent
          showCloseButton={!!user}
          className="max-h-[min(36rem,88dvh)] max-w-md w-[calc(100vw-2rem)] flex flex-col overflow-hidden sm:w-full"
        >
          <DialogHeader>
            {signInOnly ? (
              <>
                <DialogTitle className="text-lg tracking-tight">{user ? "Account" : "Welcome back"}</DialogTitle>
                <DialogDescription className="text-xs">
                  {user ? "Who is signed in on this device." : "Sign in to load your data."}
                </DialogDescription>
              </>
            ) : (
              <>
                <DialogTitle className="text-lg tracking-tight">
                  {user ? "Profiles" : "Pick your profile"}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {user
                    ? "Switch who is signed in on this device, or add someone new."
                    : "Select a profile to load your data, or create one to get started."}
                </DialogDescription>
              </>
            )}
          </DialogHeader>
          <ProfileSwitcher />
        </DialogContent>
      </Dialog>
    </ProfileDialogContext>
  )
}

export function ProfileHeaderTrigger({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const { user, account } = useUser()
  const { openProfile } = useProfileDialog()
  // Points to the "Secure your account" banner in the profile panel; drawn over the avatar, no layout.
  const claimHint = !!user && !!account?.canClaim
  const label = user ? `Open ${user.name}'s profile${claimHint ? " (secure your account)" : ""}` : "Choose a profile"
  const classes = cn(
    "mt-1.5 flex shrink-0 items-center justify-center rounded-full ring-1 transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 sm:mt-1",
    "min-h-10 min-w-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
    user ? "p-1 ring-border/50 hover:ring-primary/35 press-scale" : "ring-white/15 bg-white/[0.03] hover:bg-white/[0.07] hover:ring-white/25",
    claimHint && "relative",
    className,
  )
  const avatar = user ? (
    <>
      <UserProfileAvatar user={user} size="sm" />
      {claimHint && (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-amber-300 ring-2 ring-background"
        />
      )}
    </>
  ) : (
    <UserCircle className="size-6 text-muted-foreground" aria-hidden />
  )

  return onOpen || !user ? (
    <button type="button" className={classes} aria-label={label} title={label} onClick={user ? onOpen : openProfile}>{avatar}</button>
  ) : (
    <Link href={hubExpandHref("profile")} className={classes} aria-label={label} title={label}>{avatar}</Link>
  )
}
