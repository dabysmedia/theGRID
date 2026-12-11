/**
 * Per-profile, per-device app experience preferences (Settings → App experience).
 *
 * These are device-feel choices — motion, haptics, screen wake, gestures — so
 * they live in localStorage keyed by profile rather than in the database: the
 * same person can want haptics on their phone and not care on a tablet.
 */

export interface AppPreferences {
  /** Strip page/scene animations and transitions, regardless of the OS setting. */
  reduceMotion: boolean
  /** Vibrate on set logs, rest-timer completion and barcode scans. */
  haptics: boolean
  /** Hold a screen wake lock while a workout is in progress. */
  keepAwake: boolean
  /** Pull down at the top of a page to refresh synced data. */
  pullToRefresh: boolean
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  reduceMotion: false,
  haptics: true,
  keepAwake: true,
  pullToRefresh: true,
}

export const APP_PREFERENCES_CHANGED_EVENT = "grid:app-prefs-changed"

const ACTIVE_USER_KEY = "theGRID_activeUser"
export const appPreferencesKey = (userId: string) => `theGRID_appPrefs_${userId}`

/** Merge a stored value over the defaults, ignoring anything that isn't a boolean flag we know. */
export function parseAppPreferences(raw: string | null | undefined): AppPreferences {
  const prefs = { ...DEFAULT_APP_PREFERENCES }
  if (!raw) return prefs
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return prefs
    for (const key of Object.keys(DEFAULT_APP_PREFERENCES) as (keyof AppPreferences)[]) {
      const value = (parsed as Record<string, unknown>)[key]
      if (typeof value === "boolean") prefs[key] = value
    }
  } catch {
    // Corrupt storage falls back to defaults.
  }
  return prefs
}

function activeUserId(): string | null {
  try {
    const raw = localStorage.getItem(ACTIVE_USER_KEY)
    if (!raw) return null
    return (JSON.parse(raw) as { id?: string }).id ?? null
  } catch {
    return null
  }
}

export function readAppPreferences(userId?: string | null): AppPreferences {
  if (typeof window === "undefined") return DEFAULT_APP_PREFERENCES
  const id = userId ?? activeUserId()
  if (!id) return DEFAULT_APP_PREFERENCES
  try {
    return parseAppPreferences(localStorage.getItem(appPreferencesKey(id)))
  } catch {
    return DEFAULT_APP_PREFERENCES
  }
}

export function writeAppPreferences(userId: string, patch: Partial<AppPreferences>) {
  const next = { ...readAppPreferences(userId), ...patch }
  try {
    localStorage.setItem(appPreferencesKey(userId), JSON.stringify(next))
  } catch {
    // Private mode / blocked storage: the change still applies for this session below.
  }
  window.dispatchEvent(new CustomEvent(APP_PREFERENCES_CHANGED_EVENT))
}

/** `navigator.vibrate`, unless the active profile turned haptics off. */
export function haptic(pattern: number | number[]) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return
  if (!readAppPreferences().haptics) return
  navigator.vibrate(pattern)
}
