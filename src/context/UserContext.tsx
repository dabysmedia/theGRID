"use client"

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useState,
  useEffect,
  type ReactNode,
} from "react"
import type { TrainingStyle } from "@/lib/workouts/training-style"
import type { TrainingSplit } from "@/lib/workouts/training-split"
import {
  apiFetch,
  changeSession,
  isSessionCurrent,
  markSessionChanged,
  sessionGeneration,
  sessionSettled,
} from "@/lib/api-fetch"
import {
  DEFAULT_AUTH_CONFIG,
  loginModeFor,
  parseAuthConfig,
  type AccountStatus,
  type AuthConfig,
  type LoginMode,
} from "@/lib/account-client"

const STORAGE_KEY = "theGRID_activeUser"

export interface UserProfile {
  id: string
  name: string
  avatarColor: string
  avatarUrl?: string | null
  /** yyyy-MM-dd — first day calorie & weight logging resume; omitted/null = off */
  vacationResumeDate?: string | null
  workCycleEnabled?: boolean
  /** yyyy-MM-dd key for rotation day one. */
  workCycleAnchorDate?: string | null
  workCycleLength?: number
  workCyclePatternJson?: string
  workoutGoalPerCycle?: number
  trainingStyle?: TrainingStyle
  trainingSplit?: TrainingSplit
  protocolEnabled?: boolean
  /**
   * ISO time the setup wizard was finished. `null` means it still has to run;
   * `undefined` means this copy of the profile never loaded the field (the locked
   * profile list, an unlock response), which must not open the wizard.
   */
  onboardingCompletedAt?: string | null
  /** ISO creation time; only profiles created after the wizard shipped get it automatically. */
  createdAt?: string
  /** Picker list only: the profile has an account, so it signs in with email instead of its PIN. */
  claimed?: boolean
}

interface UserContextValue {
  user: UserProfile | null
  users: UserProfile[]
  loading: boolean
  switchUser: (user: UserProfile) => void
  logout: () => void
  /** Returns users on success, or `undefined` if the request failed (state is left unchanged). */
  refreshUsers: () => Promise<UserProfile[] | undefined>
  /** Login switches (GET /api/auth/config), read once on load; today's defaults until then. */
  authConfig: AuthConfig
  /** Picker only (today), picker + email sign-in (transition), or email sign-in only. */
  loginMode: LoginMode
  /** The signed-in profile's account; null while accounts are off, signed out or loading. */
  account: AccountStatus | null
  refreshAccount: () => Promise<void>
}

const UserContext = createContext<UserContextValue | null>(null)

/** GET /api/auth/me for the session on this device; null if it can't say. */
async function fetchAccountStatus(): Promise<AccountStatus | null> {
  try {
    const res = await apiFetch("/api/auth/me", { cache: "no-store" })
    return res.ok ? ((await res.json()) as AccountStatus) : null
  } catch {
    return null
  }
}

function storeUser(user: UserProfile | null) {
  try {
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {}
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [users, setUsers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [authConfig, setAuthConfig] = useState<AuthConfig>(DEFAULT_AUTH_CONFIG)
  // GET /api/users answers 410 once the picker is switched off: sign-in only from then on.
  const [pickerGone, setPickerGone] = useState(false)

  const refreshUsers = useCallback(async () => {
    try {
      // Never asks mid sign-in or sign-out: the answer would be about the cookie on its way out.
      await sessionSettled()
      const sentAt = sessionGeneration()
      const [profilesResponse, sessionResponse] = await Promise.all([
        fetch("/api/users", { cache: "no-store" }),
        fetch("/api/users/session", { cache: "no-store", credentials: "same-origin" }),
      ])
      // Without the picker there is no list, but the session (an account's) still restores.
      const gone = profilesResponse.status === 410
      if (!profilesResponse.ok && !gone) return undefined

      const list = gone ? [] : ((await profilesResponse.json()) as UserProfile[])
      // A sign-in or sign-out overlapped: this answer is about the old session, so it changes nothing.
      if (!isSessionCurrent(sentAt)) return undefined
      setPickerGone(gone)
      setUsers(list)
      if (sessionResponse.ok) {
        const session = (await sessionResponse.json()) as { user?: UserProfile }
        if (session.user) {
          const publicIdentity = list.find((candidate) => candidate.id === session.user?.id)
          const restored = { ...publicIdentity, ...session.user }
          setUser(restored)
          storeUser(restored)
        }
      } else if (sessionResponse.status === 401) {
        setUser(null)
        storeUser(null)
      }
      return list
    } catch {}
    return undefined
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadAuthConfig() {
      try {
        const res = await fetch("/api/auth/config", { cache: "no-store" })
        if (res.ok && !cancelled) setAuthConfig(parseAuthConfig(await res.json()))
      } catch {
        /* keeps today's picker */
      }
    }

    async function init() {
      // Both before `loading` ends, so the locked screen opens as the right one (picker or sign-in).
      await Promise.all([refreshUsers(), loadAuthConfig()])
      if (!cancelled) setLoading(false)
    }

    void init()
    return () => { cancelled = true }
  }, [refreshUsers])

  // The signed-in profile's account status; only asked for while accounts are on.
  const userId = user?.id ?? null
  const accountLogin = authConfig.accountLogin
  const [accountState, setAccountState] = useState<{ userId: string; status: AccountStatus } | null>(null)
  const refreshAccount = useCallback(async () => {
    if (!userId || !accountLogin) return
    const status = await fetchAccountStatus()
    if (status) setAccountState({ userId, status })
  }, [userId, accountLogin])

  useEffect(() => {
    if (!userId || !accountLogin) return
    let cancelled = false
    void fetchAccountStatus().then((status) => {
      if (status && !cancelled) setAccountState({ userId, status })
    })
    return () => { cancelled = true }
  }, [userId, accountLogin])

  // An answer for an earlier profile never shows for the one signed in now.
  const account = accountLogin && accountState && accountState.userId === userId ? accountState.status : null
  const loginMode = loginModeFor(authConfig, pickerGone)

  const switchUser = useCallback((u: UserProfile) => {
    setUser(u)
    storeUser(u)
  }, [])

  const signOutHere = useCallback(() => {
    setUser(null)
    storeUser(null)
  }, [])

  const logout = useCallback(() => {
    void changeSession(() => fetch("/api/users/session", { method: "DELETE", credentials: "same-origin" })).catch(
      () => {},
    )
    signOutHere()
  }, [signOutHere])

  useEffect(() => {
    // The server already refused that cookie, so there is nothing to revoke: only this device signs
    // out. (A DELETE here would carry whatever cookie is current, maybe one a sign-in just set.)
    const onExpired = () => signOutHere()
    // Another tab signing in or out changes the cookie this tab sends.
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) markSessionChanged()
    }
    window.addEventListener("grid:session-expired", onExpired)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener("grid:session-expired", onExpired)
      window.removeEventListener("storage", onStorage)
    }
  }, [signOutHere])

  const value = useMemo<UserContextValue>(
    () => ({
      user,
      users,
      loading,
      switchUser,
      logout,
      refreshUsers,
      authConfig,
      loginMode,
      account,
      refreshAccount,
    }),
    [user, users, loading, switchUser, logout, refreshUsers, authConfig, loginMode, account, refreshAccount]
  )

  return <UserContext value={value}>{children}</UserContext>
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext)
  if (!ctx) throw new Error("useUser must be used within UserProvider")
  return ctx
}
