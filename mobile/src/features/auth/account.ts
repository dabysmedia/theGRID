/**
 * The signed-in profile's account (`GET /api/auth/me`): whether it has one, its email, and
 * whether to offer "Secure your account". Read only while accounts are on, so with today's
 * login switches the app never asks.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"

import type { AccountStatus } from "~/api/auth"
import { useApi } from "~/data/query"
import { useAuthConfig } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"

export const ACCOUNT_PATH = "/api/auth/me"

export function useAccountStatus(): { status: AccountStatus | null; loading: boolean; failed: boolean } {
  const { flags, learn } = useAuthConfig()
  const query = useApi<AccountStatus>(flags.accountLogin ? ACCOUNT_PATH : null, { staleTime: 60_000 })
  // The answer carries the server's current switches: keep the app's in step.
  const served = query.data?.flags
  useEffect(() => {
    if (served) learn(served)
  }, [served, learn])
  return {
    status: flags.accountLogin ? (query.data ?? null) : null,
    loading: flags.accountLogin && query.isLoading,
    failed: flags.accountLogin && query.error != null && query.data == null,
  }
}

/** Read the account again (after a claim, a password change). */
export function useReloadAccount(): () => Promise<void> {
  const client = useQueryClient()
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  return useCallback(
    () => client.invalidateQueries({ queryKey: ["api", userId, ACCOUNT_PATH] }),
    [client, userId],
  )
}

/* ── "Secure your account" banner: "Later" hides it until the app is next opened ── */

const putOff = new Set<string>()

export function bannerPutOff(userId: string): boolean {
  return putOff.has(userId)
}

export function putOffBanner(userId: string): void {
  putOff.add(userId)
}
