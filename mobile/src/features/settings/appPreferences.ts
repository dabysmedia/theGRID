/**
 * Per-profile, per-device app experience preferences (Settings → App experience).
 * Port of src/lib/app-preferences.ts + use-app-preferences.ts: the same fields, defaults
 * and storage key, kept in AsyncStorage instead of `localStorage`.
 *
 * Provider-free: one in-memory copy per profile, shared by every `useAppPreferences()`
 * on screen, so a toggle in Settings is seen at once by any screen that reads it.
 *
 *   const { prefs, update, ready } = useAppPreferences()
 *   if (prefs.keepAwake) …
 */
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useCallback, useEffect, useSyncExternalStore } from "react"

import {
  DEFAULT_APP_PREFERENCES,
  appPreferencesKey,
  parseAppPreferences,
  type AppPreferences,
} from "@/lib/app-preferences"

import { useSession } from "~/session/SessionContext"
import { setHapticsEnabled } from "~/ui/haptics"

export { DEFAULT_APP_PREFERENCES, type AppPreferences }

const loaded = new Map<string, AppPreferences>()
const loading = new Map<string, Promise<AppPreferences>>()
const listeners = new Set<() => void>()

function publish(userId: string, prefs: AppPreferences) {
  loaded.set(userId, prefs)
  setHapticsEnabled(prefs.haptics)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The profile's stored preferences over the defaults. Never rejects: unreadable storage gives the defaults. */
export function loadAppPreferences(userId: string): Promise<AppPreferences> {
  const known = loaded.get(userId)
  if (known) return Promise.resolve(known)
  const pending = loading.get(userId)
  if (pending) return pending
  const request = AsyncStorage.getItem(appPreferencesKey(userId))
    .then((raw) => parseAppPreferences(raw))
    .catch(() => ({ ...DEFAULT_APP_PREFERENCES }))
    .then((prefs) => {
      loading.delete(userId)
      // A save that landed while this read was in flight is the newer value.
      const current = loaded.get(userId)
      if (current) return current
      publish(userId, prefs)
      return prefs
    })
  loading.set(userId, request)
  return request
}

/** Merge `patch` into the profile's preferences. The change applies at once; storage follows. */
export async function saveAppPreferences(userId: string, patch: Partial<AppPreferences>): Promise<AppPreferences> {
  const next = { ...(await loadAppPreferences(userId)), ...patch }
  publish(userId, next)
  try {
    await AsyncStorage.setItem(appPreferencesKey(userId), JSON.stringify(next))
  } catch {
    // Blocked or full storage: the change still holds for this run of the app.
  }
  return next
}

/** The preferences already in memory for a profile (the defaults until they have been loaded). */
export function peekAppPreferences(userId: string | null | undefined): AppPreferences {
  return (userId ? loaded.get(userId) : undefined) ?? DEFAULT_APP_PREFERENCES
}

/** The signed-in profile's app experience preferences, live across every screen that reads them. */
export function useAppPreferences() {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const stored = useSyncExternalStore(
    subscribe,
    () => (userId ? loaded.get(userId) : undefined),
    () => undefined,
  )

  useEffect(() => {
    if (userId) void loadAppPreferences(userId)
  }, [userId])

  const update = useCallback(
    (patch: Partial<AppPreferences>) => {
      if (userId) void saveAppPreferences(userId, patch)
    },
    [userId],
  )

  return { prefs: stored ?? DEFAULT_APP_PREFERENCES, update, ready: stored !== undefined }
}
