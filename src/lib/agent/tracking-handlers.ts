import "server-only"

import { NextRequest } from "next/server"
import { matchTrackingRoute, type TrackingMethod, type TrackingRoute } from "@/lib/agent/tracking-routes"

type Handler = (req: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>

const loadRoute: Record<TrackingRoute, () => Promise<Partial<Record<TrackingMethod, Handler>>>> = {
  "alcohol": () => import("@/app/api/alcohol/route"),
  "bowel": () => import("@/app/api/bowel/route"),
  "calories": () => import("@/app/api/calories/route"),
  "calories/frequent": () => import("@/app/api/calories/frequent/route"),
  "cardio": () => import("@/app/api/cardio/route"),
  "dashboard": () => import("@/app/api/dashboard/route"),
  "exercise-library": () => import("@/app/api/exercise-library/route"),
  "food-search": () => import("@/app/api/food-search/route"),
  "goals": () => import("@/app/api/goals/route"),
  "habits": () => import("@/app/api/habits/route"),
  "habits/complete": () => import("@/app/api/habits/complete/route"),
  "journal": () => import("@/app/api/journal/route"),
  "long-goals": () => import("@/app/api/long-goals/route"),
  "long-goals/entries": () => import("@/app/api/long-goals/entries/route"),
  "peptides": () => import("@/app/api/peptides/route"),
  "peptides/daily": () => import("@/app/api/peptides/daily/route"),
  "progress": () => import("@/app/api/progress/route"),
  "recipes": () => import("@/app/api/recipes/route"),
  "recovery/catalog": () => import("@/app/api/recovery/catalog/route"),
  "recovery/daily": () => import("@/app/api/recovery/daily/route"),
  "recovery/injuries": () => import("@/app/api/recovery/injuries/route"),
  "recovery/injuries/[id]": () => import("@/app/api/recovery/injuries/[id]/route"),
  "recovery/injuries/[id]/treatments": () => import("@/app/api/recovery/injuries/[id]/treatments/route"),
  "recovery/treatments": () => import("@/app/api/recovery/treatments/route"),
  "running": () => import("@/app/api/running/route"),
  "saved-meals": () => import("@/app/api/saved-meals/route"),
  "sleep": () => import("@/app/api/sleep/route"),
  "stats/monthly": () => import("@/app/api/stats/monthly/route"),
  "steps": () => import("@/app/api/steps/route"),
  "vitals": () => import("@/app/api/vitals/route"),
  "water": () => import("@/app/api/water/route"),
  "weigh-in": () => import("@/app/api/weigh-in/route"),
  "weight": () => import("@/app/api/weight/route"),
  "workout-plans": () => import("@/app/api/workout-plans/route"),
  "workout-progression": () => import("@/app/api/workout-progression/route"),
  "workout-sessions": () => import("@/app/api/workout-sessions/route"),
  "workout-sessions/[id]": () => import("@/app/api/workout-sessions/[id]/route"),
  "workout-templates": () => import("@/app/api/workout-templates/route"),
  "workouts": () => import("@/app/api/workouts/route"),
}

export async function callTrackingRoute(
  authorization: string,
  resource: string,
  method: TrackingMethod,
  query?: Record<string, string>,
  body?: Record<string, unknown>,
) {
  // Only known route paths are accepted. No tool input determines the request origin.
  const pathname = `/api/${resource}`
  const match = matchTrackingRoute(pathname, method)
  if (!match) return Response.json({ error: "Unknown or unsupported tracking route and method." }, { status: 400 })
  const handlers = await loadRoute[match.route]()
  const handler = handlers[method]
  if (!handler) return Response.json({ error: "Method unavailable." }, { status: 405 })

  const url = new URL(`http://localhost${pathname}`)
  url.search = new URLSearchParams(query).toString()
  const req = new NextRequest(url, {
    method,
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  })
  return handler(req, { params: Promise.resolve({ id: match.id ?? "" }) })
}
