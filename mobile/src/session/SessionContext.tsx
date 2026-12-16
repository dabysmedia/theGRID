import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

import { ApiError, setActiveUserId, setUnauthorizedHandler } from "~/api/client"
import { carrySessionOver } from "~/api/handover"
import { endSession, restoreSession, unlockProfile, type SessionUser } from "~/api/session"
import { unregisterPushDevice } from "~/features/push/push"

type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; user: SessionUser }

type SessionValue = {
  state: SessionState
  /** Ask the server who the stored session belongs to. True when signed in. */
  restore: () => Promise<boolean>
  /**
   * Re-read the signed-in profile after something about it changed (photo,
   * training split, work cycle…). Unlike `restore`, a server that cannot be
   * reached leaves the session as it is.
   */
  refresh: () => Promise<void>
  unlock: (userId: string, pin: string) => Promise<void>
  /**
   * Finish an account sign-in (email + password, a confirmed code, a reset): the server has
   * set the session cookie; read the profile back through it, as `unlock` does.
   */
  completeSignIn: () => Promise<SessionUser>
  signOut: () => Promise<void>
  /** The server has already ended the session (signed out everywhere, account deleted): just let go of it. */
  forget: () => void
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" })

  const apply = useCallback((user: SessionUser | null) => {
    setActiveUserId(user?.id ?? null)
    setState(user ? { status: "signedIn", user } : { status: "signedOut" })
  }, [])

  const restore = useCallback(async () => {
    try {
      // Once per phone after the server moved address: bring the session along first.
      await carrySessionOver()
      const user = await restoreSession()
      apply(user)
      return user !== null
    } catch {
      // Unreachable server: show the unlock screen, which reports the problem
      // and retries from there.
      apply(null)
      return false
    }
  }, [apply])

  const refresh = useCallback(async () => {
    try {
      apply(await restoreSession())
    } catch {
      // Offline or a server hiccup: keep showing what we have.
    }
  }, [apply])

  const completeSignIn = useCallback(async () => {
    // Read the profile back through the new session, as the web app does.
    // This also proves the cookie was kept and is being sent.
    const user = await restoreSession()
    if (!user) {
      throw new ApiError("Signed in, but the session was not kept on this device.", 401)
    }
    apply(user)
    return user
  }, [apply])

  const unlock = useCallback(
    async (userId: string, pin: string) => {
      await unlockProfile(userId, pin)
      await completeSignIn()
    },
    [completeSignIn],
  )

  const signOut = useCallback(async () => {
    // While the session still works: this phone stops getting the profile's notifications.
    await unregisterPushDevice()
    try {
      await endSession()
    } catch {
      // Signing out locally still stands if the server can't be reached.
    }
    apply(null)
  }, [apply])

  const forget = useCallback(() => apply(null), [apply])

  useEffect(() => {
    // Mirrors the web app's `grid:session-expired`: any 401 ends the session.
    setUnauthorizedHandler(() => apply(null))
    void restore()
    return () => setUnauthorizedHandler(null)
  }, [apply, restore])

  const value = useMemo(
    () => ({ state, restore, refresh, unlock, completeSignIn, signOut, forget }),
    [state, restore, refresh, unlock, completeSignIn, signOut, forget],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error("useSession must be used inside SessionProvider")
  return value
}

/** The signed-in profile. Only for screens behind the unlock guard. */
export function useUser(): SessionUser {
  const { state } = useSession()
  if (state.status !== "signedIn") throw new Error("useUser needs a signed-in session")
  return state.user
}
