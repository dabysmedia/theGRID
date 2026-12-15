/**
 * The server's login switches (`GET /api/auth/config`), read at launch and kept on the device,
 * so an offline launch shows the same way in as the last one. With today's flags (picker on,
 * accounts off) nothing in the app changes: every account screen and control stays hidden.
 *
 * The server can also tell the app mid-flow (the picker answering 410 "legacy-off", an unlock
 * answering 409 "claimed"); `learn` takes that in at once, and the next read confirms it.
 */
import AsyncStorage from "@react-native-async-storage/async-storage"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { DEFAULT_FLAGS, fetchAuthFlags, type AuthFlags } from "~/api/auth"

const STORE_KEY = "theGRID_authFlags"
/** The launch waits this long at most for a first answer when nothing is stored yet. */
const FIRST_READ_MAX_MS = 5000

type AuthConfigValue = {
  flags: AuthFlags
  /** Known well enough to choose the first screen (stored, read, or given up on). */
  ready: boolean
  /** Read the switches again; keeps the current ones when the server can't be reached. */
  reload: () => Promise<AuthFlags>
  /** What a refusal just revealed about the switches. */
  learn: (patch: Partial<AuthFlags>) => void
}

const AuthConfigContext = createContext<AuthConfigValue | null>(null)

function sameFlags(a: AuthFlags, b: AuthFlags): boolean {
  return (
    a.legacyPinLogin === b.legacyPinLogin &&
    a.accountLogin === b.accountLogin &&
    a.publicSignup === b.publicSignup &&
    a.appleLogin === b.appleLogin
  )
}

function parseStored(raw: string | null): AuthFlags | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<AuthFlags>
    if (typeof v.legacyPinLogin !== "boolean" || typeof v.accountLogin !== "boolean" || typeof v.publicSignup !== "boolean") {
      return null
    }
    return {
      legacyPinLogin: v.legacyPinLogin,
      accountLogin: v.accountLogin,
      publicSignup: v.publicSignup,
      // Stored by a build from before Sign in with Apple: off until the server says otherwise.
      appleLogin: v.accountLogin && v.appleLogin === true,
    }
  } catch {
    return null
  }
}

export function AuthConfigProvider({ children }: { children: ReactNode }) {
  const [flags, setFlags] = useState<AuthFlags>(DEFAULT_FLAGS)
  const [ready, setReady] = useState(false)
  const flagsRef = useRef(flags)

  const keep = useCallback((next: AuthFlags) => {
    if (sameFlags(flagsRef.current, next)) return
    flagsRef.current = next
    setFlags(next)
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)).catch(() => {})
  }, [])

  const reload = useCallback(async () => {
    try {
      keep(await fetchAuthFlags())
    } catch {
      // Offline or a hiccup: the last known switches stand.
    }
    return flagsRef.current
  }, [keep])

  const learn = useCallback(
    (patch: Partial<AuthFlags>) => {
      const next = { ...flagsRef.current, ...patch }
      // The same safety rules the server applies.
      if (!next.legacyPinLogin && !next.accountLogin) next.accountLogin = true
      if (!next.accountLogin) {
        next.publicSignup = false
        next.appleLogin = false
      }
      keep(next)
    },
    [keep],
  )

  useEffect(() => {
    let cancelled = false
    const giveUp = setTimeout(() => setReady(true), FIRST_READ_MAX_MS)
    void (async () => {
      const stored = parseStored(await AsyncStorage.getItem(STORE_KEY).catch(() => null))
      if (cancelled) return
      if (stored) {
        flagsRef.current = stored
        setFlags(stored)
        setReady(true)
      }
      await reload()
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
      clearTimeout(giveUp)
    }
  }, [reload])

  const value = useMemo(() => ({ flags, ready, reload, learn }), [flags, ready, reload, learn])
  return <AuthConfigContext.Provider value={value}>{children}</AuthConfigContext.Provider>
}

export function useAuthConfig(): AuthConfigValue {
  const value = useContext(AuthConfigContext)
  if (!value) throw new Error("useAuthConfig must be used inside AuthConfigProvider")
  return value
}

/** Just the switches. */
export function useAuthFlags(): AuthFlags {
  return useAuthConfig().flags
}
