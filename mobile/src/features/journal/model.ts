/**
 * The journal timeline's data: the entry shapes, the mood scale and the
 * formatters, plus the paged feed query. Port of the types, constants and
 * helpers at the top of src/app/journal/page.tsx and of its `fetchEntries`.
 */
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { CircleMinus, Minus, Sparkles, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react-native"

import type { AttachedStats } from "@/lib/journal"
import { kmToMiles } from "@/lib/units"

import { API_URL, ApiError, apiJson } from "~/api/client"

export type Scope = "everyone" | "mine"

export type EntryUser = {
  id: string
  name: string
  avatarColor: string
  avatarUrl?: string | null
}

export type JournalEntry = {
  id: string
  date: string
  content: string
  mood: number | null
  images: string[]
  attachedStats: AttachedStats
  userId: string | null
  user: EntryUser | null
  createdAt: string
  updatedAt: string
}

/** An entry as the API sends it: images and stats are JSON-encoded strings. */
type RawJournalEntry = Omit<JournalEntry, "images" | "attachedStats"> & { images: string; attachedStats: string }

type Page = { items: JournalEntry[]; nextCursor: string | null }

export const MOODS: { value: number; label: string; icon: LucideIcon; color: string }[] = [
  { value: 1, label: "Worse", icon: CircleMinus, color: "#f87171" },
  { value: 2, label: "Bad", icon: ThumbsDown, color: "#fb923c" },
  { value: 3, label: "Neutral", icon: Minus, color: "#facc15" },
  { value: 4, label: "Good", icon: ThumbsUp, color: "#a3e635" },
  { value: 5, label: "Great", icon: Sparkles, color: "#4ade80" },
]

function parseEntry(raw: RawJournalEntry): JournalEntry {
  let images: string[] = []
  let attachedStats: AttachedStats = {}
  try {
    const parsed: unknown = JSON.parse(raw.images || "[]")
    if (Array.isArray(parsed)) images = parsed.filter((value): value is string => typeof value === "string")
  } catch {
    // A broken list shows as no photos.
  }
  try {
    const parsed: unknown = JSON.parse(raw.attachedStats || "{}")
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) attachedStats = parsed as AttachedStats
  } catch {
    // A broken snapshot shows as no stats.
  }
  return { ...raw, images, attachedStats }
}

export function formatDurationMins(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

export function formatRunDuration(secs: number): string {
  return formatDurationMins(Math.round(secs / 60))
}

export function formatRunDistanceMi(distanceKm: number): string {
  return `${kmToMiles(distanceKm).toFixed(1)} mi`
}

/** Photo paths are stored relative to the web app's origin. */
export function photoUri(url: string): string {
  return url.startsWith("/") && API_URL ? `${API_URL}${url}` : url
}

const timelineKey = (userId: string, scope: Scope) => ["api", userId, "/api/journal", scope] as const

/**
 * The timeline, a page of 24 at a time. Its key starts with "api", so anything
 * that saves a log (a workout's progress photo included) refreshes it.
 */
export function useTimeline(userId: string, scope: Scope) {
  const client = useQueryClient()
  const query = useInfiniteQuery<Page, ApiError, InfiniteData<Page, string | null>, ReturnType<typeof timelineKey>, string | null>({
    queryKey: timelineKey(userId, scope),
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const params: string[] = []
      if (scope === "mine") params.push("scope=mine")
      if (pageParam) params.push(`cursor=${encodeURIComponent(pageParam)}`)
      const data = await apiJson<{ items?: RawJournalEntry[]; nextCursor?: string | null }>(
        `/api/journal${params.length ? `?${params.join("&")}` : ""}`,
      )
      return {
        items: Array.isArray(data.items) ? data.items.map(parseEntry) : [],
        nextCursor: data.nextCursor ?? null,
      }
    },
    getNextPageParam: (last) => last.nextCursor,
  })

  /** Drop a deleted entry from what is on screen without waiting for a refetch. */
  const remove = (id: string) => {
    for (const each of ["everyone", "mine"] as const) {
      client.setQueryData<InfiniteData<Page, string | null>>(timelineKey(userId, each), (previous) =>
        previous
          ? { ...previous, pages: previous.pages.map((page) => ({ ...page, items: page.items.filter((e) => e.id !== id) })) }
          : previous,
      )
    }
  }

  return { query, entries: query.data?.pages.flatMap((page) => page.items) ?? [], remove }
}
