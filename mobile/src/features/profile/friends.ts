import AsyncStorage from "@react-native-async-storage/async-storage"
import { useQueries } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import type { CommunityPerson, CommunitySummary } from "@/lib/communities/types"
import type { CommunityMonth } from "@/lib/community"

import { communityMonthPath, usePrefetchCommunities } from "~/features/communities/swap"
import { useActiveDate } from "~/state/ActiveDate"

export type Friend = CommunityPerson & { groups: string[] }

/** A private list, scoped to the signed-in profile. Only IDs live on disk.
 * Names, images and memberships come from the crews the Hub already loads. */
export function useFriends(userId: string, groups: CommunitySummary[]) {
  const { activeDate } = useActiveDate()
  const month = activeDate.slice(0, 7)
  // Also warm the other crews when the Hub hasn’t mounted its community selector yet.
  usePrefetchCommunities(month)
  const crews = useQueries({
    queries: groups.map(({ id }) => ({
      queryKey: ["api", userId, communityMonthPath(month, id)],
      enabled: false,
      select: (data: CommunityMonth) => data.members,
    })),
  })
  const directory = new Map<string, Friend>()
  const faces = new Map<string, CommunityPerson[]>()
  groups.forEach((group, index) => {
    const preview: CommunityPerson[] = []
    for (const { id, name, avatarColor, avatarUrl } of crews[index].data ?? []) {
      if (id === userId) continue
      if (preview.length < 3) preview.push({ id, name, avatarColor, avatarUrl })
      const person = directory.get(id)
      if (person) person.groups.push(group.name)
      else directory.set(id, { id, name, avatarColor, avatarUrl, groups: [group.name] })
    }
    faces.set(group.id, preview)
  })

  const key = "thegrid:friends:v1:" + userId
  const [ids, setIds] = useState<string[] | null>(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let alive = true
    setError("")
    AsyncStorage.getItem(key).then((raw) => {
      const saved: unknown = raw ? JSON.parse(raw) : []
      if (!Array.isArray(saved)) throw new Error("Invalid list")
      if (alive) setIds(saved.filter((id): id is string => typeof id === "string"))
    }).catch(() => {
      if (alive) setError("Couldn’t open your friends list.")
    })
    return () => { alive = false }
  }, [key, retry])

  const selected = new Set(ids)
  async function toggle(id: string) {
    if (!ids || saving) return
    const next = selected.has(id) ? ids.filter((value) => value !== id) : [id, ...ids]
    setSaving(true)
    setError("")
    try {
      await AsyncStorage.setItem(key, JSON.stringify(next))
      setIds(next)
    } catch {
      setError("Couldn’t save that change. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return {
    friends: (ids ?? []).flatMap((id) => directory.get(id) ?? []),
    people: Array.from(directory.values()).sort((a, b) => a.name.localeCompare(b.name)),
    faces, selected, toggle, saving, error,
    ready: ids !== null,
    loading: crews.some((crew) => crew.isFetching && !crew.data),
    missing: crews.some((crew) => !crew.data),
    retry: () => setRetry((value) => value + 1),
  }
}
