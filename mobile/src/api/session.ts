import { ApiError, apiJson } from "~/api/client"

/** Identity only: what the locked profile picker may show. */
export type Profile = {
  id: string
  name: string
  avatarColor: string
  avatarUrl: string | null
  /**
   * The profile has an account and signs in with email, not its PIN (only while accounts
   * are on). Undefined from a server that predates accounts.
   */
  claimed?: boolean
}

/** The signed-in profile, with the private settings the session endpoint adds. */
export type SessionUser = Profile & {
  /** yyyy-MM-dd: first day calorie and weight logging resume; null = not on vacation. */
  vacationResumeDate?: string | null
  workCycleEnabled?: boolean
  workCycleAnchorDate?: string | null
  workCycleLength?: number
  workCyclePatternJson?: string
  workoutGoalPerCycle?: number
  trainingStyle?: string
  trainingSplit?: string
  /** Null until plan setup is finished; undefined from a server that predates it. */
  onboardingCompletedAt?: string | null
  /** "guide" (or null) prompts on the hub until the week is planned; "self" keeps prompts in the bell. */
  planMode?: string | null
  /** ISO creation time; with onboardingCompletedAt, decides whether plan setup opens on its own. */
  createdAt?: string
  /** The profile's banner: a design (COVER_PRESETS in src/lib/profile-look.ts), or a photo that wins over it. */
  coverPreset?: string | null
  coverUrl?: string | null
  /** The line under the name on the profile. */
  bio?: string | null
}

const JSON_HEADERS = { "Content-Type": "application/json" }

/** Everyone on the server, identity only. Needs no session. */
export function listProfiles(): Promise<Profile[]> {
  // Never from an HTTP cache: the server sends this without Cache-Control, and a stored 410
  // (picker off) would keep the picker away after the switch is turned back on.
  return apiJson<Profile[]>(`/api/users?_=${Date.now()}`)
}

/** The profile the stored session cookie belongs to, or null when there is none. */
export async function restoreSession(): Promise<SessionUser | null> {
  try {
    const data = await apiJson<{ authenticated: boolean; user?: SessionUser }>("/api/users/session")
    return data.authenticated && data.user ? data.user : null
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export async function unlockProfile(userId: string, pin: string): Promise<void> {
  await apiJson("/api/users/unlock", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ userId, pin }),
  })
}

export async function endSession(): Promise<void> {
  await apiJson("/api/users/session", { method: "DELETE" })
}
