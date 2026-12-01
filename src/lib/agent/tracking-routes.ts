// Only profile-owned tracking routes and shared reference data belong here.
export const trackingRoutes = {
  "alcohol": "GET POST",
  "bowel": "GET POST",
  "calories": "GET POST",
  "calories/frequent": "GET",
  "cardio": "GET POST PUT",
  "dashboard": "GET",
  "exercise-library": "GET",
  "food-search": "GET",
  "goals": "GET POST PUT",
  "habits": "GET POST PUT",
  "habits/complete": "POST",
  "journal": "GET POST",
  "long-goals": "GET POST PUT",
  "long-goals/entries": "POST",
  "peptides": "GET POST",
  "peptides/daily": "GET POST",
  "progress": "GET",
  "recipes": "GET POST",
  "recovery/catalog": "GET",
  "recovery/daily": "GET POST",
  "recovery/injuries": "GET POST",
  "recovery/injuries/[id]": "PATCH",
  "recovery/injuries/[id]/treatments": "GET POST",
  "recovery/treatments": "PATCH",
  "running": "GET POST",
  "saved-meals": "GET POST PUT",
  "sleep": "GET POST",
  "stats/monthly": "GET",
  "steps": "GET POST",
  "vitals": "GET",
  "water": "GET POST PUT",
  "weigh-in": "GET POST",
  "weight": "GET POST",
  "workout-plans": "GET POST",
  "workout-progression": "GET POST",
  "workout-sessions": "GET POST",
  "workout-sessions/[id]": "GET PUT",
  "workout-templates": "GET POST",
  "workouts": "GET POST",
} as const

export type TrackingRoute = keyof typeof trackingRoutes
export type TrackingMethod = "GET" | "POST" | "PUT" | "PATCH"

export function matchTrackingRoute(pathname: string, method: string) {
  const path = pathname.slice("/api/".length)
  if (!pathname.startsWith("/api/")) return null

  const dynamic = path.match(/^(workout-sessions|recovery\/injuries)\/([a-zA-Z0-9_-]{1,128})(\/treatments)?$/)
  const template = dynamic
    ? `${dynamic[1]}/[id]${dynamic[3] ?? ""}`
    : path
  // Match static routes first, including /recovery/injuries.
  const route = Object.hasOwn(trackingRoutes, path) && !path.includes("[") ? path : template
  if (!Object.hasOwn(trackingRoutes, route) || (route === path && path.includes("["))) return null
  const key = route as TrackingRoute
  if (!trackingRoutes[key].split(" ").includes(method)) return null
  return { route: key, id: dynamic?.[2] }
}
