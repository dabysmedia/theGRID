"use client"

import { apiFetch } from "@/lib/api-fetch"
import type {
  CommunitiesResponse,
  CommunityDetail,
  CommunityInviteCandidate,
  CommunitySummary,
} from "@/lib/communities/types"

/**
 * Fired on window after anything that changes whose data the crew surfaces show: switching
 * community, joining, leaving, removing someone. The hub, Community board, profile ranks
 * and journal listen and refetch.
 */
export const COMMUNITY_CHANGED_EVENT = "grid:community-changed"

export function notifyCommunityChanged() {
  window.dispatchEvent(new Event(COMMUNITY_CHANGED_EVENT))
}

/** The server's message, or a fallback, as an Error. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, { cache: "no-store", ...init })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error((data && typeof data.error === "string" && data.error) || "Something went wrong. Try again.")
  return data as T
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})

const at = (id: string) => "/api/communities/" + encodeURIComponent(id)

export const communitiesApi = {
  list: () => request<CommunitiesResponse>("/api/communities"),
  create: (name: string) => request<CommunitySummary>("/api/communities", json("POST", { name })),
  setActive: (communityId: string) =>
    request<CommunitiesResponse>("/api/communities/active", json("PUT", { communityId })),
  detail: (id: string) => request<CommunityDetail>(at(id)),
  update: (id: string, body: { name?: string; color?: string; autoJoin?: boolean }) =>
    request<CommunityDetail>(at(id), json("PATCH", body)),
  remove: (id: string) => request<{ ok: true }>(at(id), { method: "DELETE" }),
  uploadImage: (id: string, file: Blob) => {
    const form = new FormData()
    form.set("file", new File([file], "community.jpg", { type: file.type || "image/jpeg" }))
    return request<CommunityDetail>(at(id) + "/image", { method: "POST", body: form })
  },
  removeImage: (id: string) => request<CommunityDetail>(at(id) + "/image", { method: "DELETE" }),
  /** Leave (your own id) or, as organizer, remove someone. */
  removeMember: (id: string, userId: string) =>
    request<{ ok: true }>(at(id) + "/members/" + encodeURIComponent(userId), { method: "DELETE" }),
  setRole: (id: string, userId: string, role: "organizer" | "member") =>
    request<CommunityDetail>(at(id) + "/members/" + encodeURIComponent(userId), json("PATCH", { role })),
  search: (id: string, query: string, signal?: AbortSignal) =>
    request<{ candidates: CommunityInviteCandidate[] }>(
      at(id) + "/invites?q=" + encodeURIComponent(query),
      { signal },
    ),
  invite: (id: string, userId: string) =>
    request<CommunityDetail>(at(id) + "/invites", json("POST", { userId })),
  withdraw: (id: string, inviteId: string) =>
    request<CommunityDetail>(at(id) + "/invites/" + encodeURIComponent(inviteId), { method: "DELETE" }),
  respond: (inviteId: string, action: "accept" | "decline") =>
    request<CommunitiesResponse>(
      "/api/communities/invites/" + encodeURIComponent(inviteId),
      json("POST", { action }),
    ),
}
