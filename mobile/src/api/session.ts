import { ApiError, apiJson } from "~/api/client"

export type Profile = {
  id: string
  name: string
  avatarColor: string
  avatarUrl: string | null
}

const JSON_HEADERS = { "Content-Type": "application/json" }

/** Everyone on the server, identity only. Needs no session. */
export function listProfiles(): Promise<Profile[]> {
  return apiJson<Profile[]>("/api/users")
}

/** The profile the stored session cookie belongs to, or null when there is none. */
export async function restoreSession(): Promise<Profile | null> {
  try {
    const data = await apiJson<{ authenticated: boolean; user?: Profile }>("/api/users/session")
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
