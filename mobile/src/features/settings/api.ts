/**
 * How the Settings blocks talk to the server. The web blocks read the body of a failed
 * response for its own `error` wording and fall back to a line of their own, so `request`
 * hands back the status and the body instead of throwing; and `useSessionRefresh` is the
 * web's `refreshUsers()`: re-read the signed-in profile so the hub follows a changed setting.
 */
import { useCallback } from "react"

import { apiFetch } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { useSession } from "~/session/SessionContext"

export type Reply<T> = {
  ok: boolean
  status: number
  /** The JSON body, or an empty object when there was none. */
  data: Partial<T> & { error?: string }
}

/** Send a request for the signed-in profile. Rejects (with `ApiError`) only when the server cannot be reached. */
export async function request<T = Record<string, never>>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Reply<T>> {
  const response = await apiFetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data: Partial<T> & { error?: string } = {}
  try {
    const parsed: unknown = await response.json()
    if (parsed && typeof parsed === "object") data = parsed as Partial<T> & { error?: string }
  } catch {
    // No JSON body: the caller falls back to its own wording.
  }
  return { ok: response.ok, status: response.status, data }
}

/** The server's own error line, when it sent one. */
export function serverError(reply: Reply<unknown>, fallback: string): string {
  return typeof reply.data.error === "string" && reply.data.error ? reply.data.error : fallback
}

/**
 * Call after saving a setting that lives on the profile (work schedule, vacation, protocol):
 * the session's user is read again, and every screen's data refetches, so the hub shows the change.
 */
export function useSessionRefresh() {
  const { refresh } = useSession()
  const logSaved = useLogSaved()
  return useCallback(async () => {
    await refresh()
    void logSaved()
  }, [refresh, logSaved])
}
