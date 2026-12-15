import { QueryClient, QueryClientProvider, focusManager, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, type ReactNode } from "react"
import { AppState, Platform } from "react-native"

import { ApiError, apiJson } from "~/api/client"
import { useSession } from "~/session/SessionContext"

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The web app refetches on focus and after every save; data is never
      // treated as fresh for long.
      staleTime: 15_000,
      gcTime: 10 * 60_000,
      retry: (failures, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 2,
    },
  },
})

/** Refetch when the app returns to the foreground, like the web app's focus / visibility refresh. */
function useForegroundRefetch() {
  useEffect(() => {
    if (Platform.OS === "web") return
    const subscription = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active")
    })
    return () => subscription.remove()
  }, [])
}

export function QueryProvider({ children }: { children: ReactNode }) {
  useForegroundRefetch()
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

/**
 * GET a web API path for the signed-in profile.
 *
 *   const { data, isLoading, error } = useApi<DashboardData>(`/api/dashboard?d=${day}`)
 *
 * Pass `null` as the path to hold the request (a missing id, a disabled feature).
 * The cache is per profile, so switching profiles never shows the other one's data.
 */
export function useApi<T>(path: string | null, options?: { refetchInterval?: number; staleTime?: number }) {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  return useQuery<T, ApiError>({
    queryKey: ["api", userId, path],
    queryFn: () => apiJson<T>(path as string),
    enabled: userId != null && path != null,
    placeholderData: (previous, previousQuery) =>
      // Keep the last payload on screen while a new day or month loads, but only
      // this profile's.
      previousQuery?.queryKey[1] === userId ? previous : undefined,
    ...options,
  })
}

/**
 * Call after anything is saved (the web app's `grid:log-saved` event): every
 * screen's data refetches, so the hub, rings and grade all pick the change up.
 */
export function useLogSaved() {
  const client = useQueryClient()
  return useCallback(() => client.invalidateQueries({ queryKey: ["api"] }), [client])
}

/** POST / PUT / PATCH / DELETE JSON to the web API. Throws `ApiError` with the server's message. */
export function apiSend<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  return apiJson<T>(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
