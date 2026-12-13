/**
 * Which areas the hub shows and in what order: the reader's own hub.
 *
 * The overview at the top (the grade, the crew and the rings) always leads.
 * Below it each tracker's area can be switched off or moved. Hiding an area is
 * display-only: everything the grade counts still counts, and anything already
 * logged or synced is kept.
 *
 * Per profile, per device (like Settings → App experience), in AsyncStorage.
 * Provider-free: one in-memory copy per profile shared by every reader, so a
 * change on the layout screen shows on the hub at once.
 *
 *   const { layout, visible, update, ready } = useHubLayout()
 */
import AsyncStorage from "@react-native-async-storage/async-storage"
import type { LucideIcon } from "lucide-react-native"
import { Droplets, Dumbbell, Footprints, HeartPulse, Moon, Scale, Syringe, Utensils, Zap } from "lucide-react-native"
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"

import { useSession } from "~/session/SessionContext"
import { accents } from "~/theme"

/** The hub's movable areas, in the default order (most used first). */
export const HUB_AREAS = ["food", "training", "steps", "sleep", "weight", "readiness", "cardio", "water", "protocol"] as const
export type HubArea = (typeof HUB_AREAS)[number]

export const HUB_AREA_META: Record<HubArea, { title: string; caption: string; color: string; icon: LucideIcon }> = {
  food: { title: "Food", caption: "Calories, macros and the day's meals", color: accents.food, icon: Utensils },
  training: { title: "Training", caption: "Workouts and your rotation", color: accents.training, icon: Dumbbell },
  steps: { title: "Steps", caption: "Daily steps and the week", color: accents.steps, icon: Footprints },
  sleep: { title: "Sleep", caption: "Last night and your nights", color: accents.sleep, icon: Moon },
  weight: { title: "Weight", caption: "Weigh-ins and the trend", color: accents.weight, icon: Scale },
  readiness: { title: "Readiness", caption: "Heart rate, HRV and recovery", color: accents.heart, icon: HeartPulse },
  cardio: { title: "Cardio", caption: "Sessions and weekly minutes", color: accents.cardio, icon: Zap },
  water: { title: "Water", caption: "Ounces through the day", color: accents.water, icon: Droplets },
  protocol: { title: "Protocol", caption: "Peptide and protocol doses", color: accents.protocol, icon: Syringe },
}

export type HubLayout = {
  /** Every area, in the reader's order. */
  order: HubArea[]
  /** Areas switched off. */
  hidden: HubArea[]
  /** The reader has chosen (in setup or on the layout screen); false while it is still the default. */
  chosen: boolean
}

export const DEFAULT_HUB_LAYOUT: HubLayout = { order: [...HUB_AREAS], hidden: [], chosen: false }

const storageKey = (userId: string) => `theGRID_hubLayout_${userId}`

const isArea = (value: unknown): value is HubArea => typeof value === "string" && (HUB_AREAS as readonly string[]).includes(value)

/** A stored layout over the defaults: unknown areas dropped, areas added since it was saved placed where they belong. */
export function parseHubLayout(raw: string | null | undefined): HubLayout {
  if (!raw) return { ...DEFAULT_HUB_LAYOUT, order: [...HUB_AREAS] }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof HubLayout, unknown>>
    const stored = Array.isArray(parsed.order) ? parsed.order.filter(isArea) : []
    const order = [...new Set(stored)]
    // A new area goes in after the area that comes before it by default.
    for (const area of HUB_AREAS) {
      if (order.includes(area)) continue
      const before = HUB_AREAS.slice(0, HUB_AREAS.indexOf(area)).reverse().find((other) => order.includes(other))
      order.splice(before ? order.indexOf(before) + 1 : 0, 0, area)
    }
    const hidden = Array.isArray(parsed.hidden) ? [...new Set(parsed.hidden.filter(isArea))] : []
    return { order, hidden, chosen: parsed.chosen === true }
  } catch {
    return { ...DEFAULT_HUB_LAYOUT, order: [...HUB_AREAS] }
  }
}

const loaded = new Map<string, HubLayout>()
const loading = new Map<string, Promise<HubLayout>>()
const listeners = new Set<() => void>()

function publish(userId: string, layout: HubLayout) {
  loaded.set(userId, layout)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function loadHubLayout(userId: string): Promise<HubLayout> {
  const known = loaded.get(userId)
  if (known) return Promise.resolve(known)
  const pending = loading.get(userId)
  if (pending) return pending
  const request = AsyncStorage.getItem(storageKey(userId))
    .then((raw) => parseHubLayout(raw))
    .catch(() => parseHubLayout(null))
    .then((layout) => {
      loading.delete(userId)
      const current = loaded.get(userId)
      if (current) return current
      publish(userId, layout)
      return layout
    })
  loading.set(userId, request)
  return request
}

export async function saveHubLayout(userId: string, patch: Partial<HubLayout>): Promise<HubLayout> {
  const next = { ...(await loadHubLayout(userId)), ...patch }
  publish(userId, next)
  try {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next))
  } catch {
    // Blocked or full storage: the change still holds for this run of the app.
  }
  return next
}

/** The signed-in profile's hub layout, live across every screen that reads it. */
export function useHubLayout() {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const stored = useSyncExternalStore(
    subscribe,
    () => (userId ? loaded.get(userId) : undefined),
    () => undefined,
  )

  useEffect(() => {
    if (userId) void loadHubLayout(userId)
  }, [userId])

  const update = useCallback(
    (patch: Partial<HubLayout>) => {
      if (userId) void saveHubLayout(userId, { ...patch, chosen: true })
    },
    [userId],
  )

  const layout = stored ?? DEFAULT_HUB_LAYOUT
  const visible = useMemo(() => layout.order.filter((area) => !layout.hidden.includes(area)), [layout])
  const shows = useCallback((area: HubArea) => !layout.hidden.includes(area), [layout])
  return { layout, visible, shows, update, ready: stored !== undefined }
}
