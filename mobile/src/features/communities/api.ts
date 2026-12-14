/**
 * Communities for the app: the same /api/communities routes the web's
 * src/lib/communities/client.ts calls. Anything that changes whose data the
 * crew surfaces show (switching, joining, leaving, removing someone) refetches
 * every screen, the app's counterpart of the web's `grid:community-changed`.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { Platform } from "react-native"

import type {
  CommunitiesResponse,
  CommunityDetail,
  CommunityInviteCandidate,
  CommunitySummary,
} from "@/lib/communities/types"

import { ApiError, apiFetch, apiJson } from "~/api/client"
import { apiSend, useApi } from "~/data/query"
import { haptic } from "~/ui/haptics"

const at = (id: string) => "/api/communities/" + encodeURIComponent(id)

export const COMMUNITIES_PATH = "/api/communities"

export const communitiesApi = {
  create: (name: string) => apiSend<CommunitySummary>("POST", COMMUNITIES_PATH, { name }),
  setActive: (communityId: string) => apiSend<CommunitiesResponse>("PUT", COMMUNITIES_PATH + "/active", { communityId }),
  update: (id: string, body: { name?: string; color?: string; autoJoin?: boolean }) =>
    apiSend<CommunityDetail>("PATCH", at(id), body),
  remove: (id: string) => apiSend<{ ok: true }>("DELETE", at(id)),
  removeImage: (id: string) => apiSend<CommunityDetail>("DELETE", at(id) + "/image"),
  /** Leave (your own id) or, as organizer, remove someone. */
  removeMember: (id: string, userId: string) =>
    apiSend<{ ok: true }>("DELETE", at(id) + "/members/" + encodeURIComponent(userId)),
  setRole: (id: string, userId: string, role: "organizer" | "member") =>
    apiSend<CommunityDetail>("PATCH", at(id) + "/members/" + encodeURIComponent(userId), { role }),
  search: (id: string, query: string, signal?: AbortSignal) =>
    apiJson<{ candidates: CommunityInviteCandidate[] }>(at(id) + "/invites?q=" + encodeURIComponent(query), { signal }),
  invite: (id: string, userId: string) => apiSend<CommunityDetail>("POST", at(id) + "/invites", { userId }),
  withdraw: (id: string, inviteId: string) =>
    apiSend<CommunityDetail>("DELETE", at(id) + "/invites/" + encodeURIComponent(inviteId)),
  respond: (inviteId: string, action: "accept" | "decline") =>
    apiSend<CommunitiesResponse>("POST", COMMUNITIES_PATH + "/invites/" + encodeURIComponent(inviteId), { action }),
  /** A picked image (square-cropped by the system picker), as the community's picture. */
  uploadImage: async (id: string, asset: { uri: string; mimeType?: string | null; file?: File | null }) => {
    const type = asset.mimeType ?? "image/jpeg"
    const name = type === "image/png" ? "community.png" : type === "image/webp" ? "community.webp" : "community.jpg"
    const form = new FormData()
    if (Platform.OS === "web") {
      const file = asset.file ?? (await (await fetch(asset.uri)).blob())
      form.append("file", file, name)
    } else {
      form.append("file", { uri: asset.uri, name, type } as unknown as Blob)
    }
    const response = await apiFetch(at(id) + "/image", { method: "POST", body: form })
    const data: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message = data && typeof (data as { error?: unknown }).error === "string" ? (data as { error: string }).error : "Upload failed"
      throw new ApiError(message, response.status)
    }
    return data as CommunityDetail
  },
}

/** The communities you're in, your invites, and which one the hub shows. */
export function useCommunities() {
  return useApi<CommunitiesResponse>(COMMUNITIES_PATH)
}

/** True when the server has no communities at all (it answers 404): a server from before they shipped. */
export function communitiesUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

/** One community's members (and, for organizers, its pending invites). Null holds it. */
export function useCommunityDetail(id: string | null) {
  return useApi<CommunityDetail>(id ? at(id) : null)
}

/** Paths whose answer depends on who's in which community. */
function readsCommunities(path: unknown) {
  return (
    typeof path === "string" &&
    (path.startsWith("/api/communit") || path.startsWith("/api/profile/overview") || path.startsWith("/api/journal"))
  )
}

/** The server's words for a failed request, or a plain fallback. */
export function communityError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return "Can’t reach the server. Try again."
    if (error.message && !error.message.startsWith("Request failed (")) return error.message
  }
  return "Something went wrong. Try again."
}

/**
 * Runs one change at a time: `busy` while it's in flight, `message` when it
 * fails. Afterwards what reads communities refetches (the crew, leaderboards,
 * profile ranks and journal), and nothing else, so the hub doesn't churn.
 */
export function useCommunityAction() {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const run = useCallback(
    async (task: () => Promise<unknown>, { success = true }: { success?: boolean } = {}): Promise<boolean> => {
      setBusy(true)
      setMessage("")
      try {
        await task()
        if (success) haptic("success")
        await client.invalidateQueries({ predicate: (query) => readsCommunities(query.queryKey[2]) })
        return true
      } catch (error) {
        setMessage(communityError(error))
        haptic("error")
        return false
      } finally {
        setBusy(false)
      }
    },
    [client],
  )
  return { busy, message, setMessage, run }
}
