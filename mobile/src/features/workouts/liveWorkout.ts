/**
 * The workout that is live right now, as the rest of the app sees it: the hub
 * shows it in place of the grade, the Training area turns its Start into
 * Resume, and the guard brings the app back to it.
 *
 * A live workout can be stepped away from (the back button on the workout,
 * then a confirm): it is "parked", and the guard leaves the reader alone while
 * they log a meal or look something up. Parking lasts for this run of the
 * app; after a relaunch the guard opens the workout again, so it is never
 * forgotten.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import { useApi } from "~/data/query"
import type { WorkoutSession } from "~/features/workouts/types"
import { useSession } from "~/session/SessionContext"

/** The live session (an array of at most one row). */
export const LIVE_WORKOUT_PATH = "/api/workout-sessions?status=active"

const isLive = (session: WorkoutSession) =>
  String(session.status ?? "")
    .trim()
    .toLowerCase() === "active"

/** The live session, or null. Refetches with every save (see useLogSaved). */
export function useLiveWorkout(): WorkoutSession | null {
  const { data } = useApi<WorkoutSession[]>(LIVE_WORKOUT_PATH)
  return Array.isArray(data) ? (data.find(isLive) ?? null) : null
}

/**
 * Puts the workout screen's own copy of the session (or none) straight into
 * the cache, so the hub shows the very latest sets the moment it is back,
 * and drops a finished or discarded one at once instead of a beat later.
 */
export function useSetLiveWorkout() {
  const client = useQueryClient()
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  return useCallback(
    (session: WorkoutSession | null) => {
      client.setQueryData(["api", userId, LIVE_WORKOUT_PATH], session ? [session] : [])
    },
    [client, userId],
  )
}

let parkedId: string | null = null

/** The reader stepped away from this workout on purpose: the guard lets them be. */
export function parkLiveWorkout(sessionId: string): void {
  parkedId = sessionId
}

export function isLiveWorkoutParked(sessionId: string | null | undefined): boolean {
  return sessionId != null && sessionId === parkedId
}

/** Workouts the reader chose to start empty: they skip the routine chooser when reopened. */
const blankIds = new Set<string>()

export function markBlankWorkout(sessionId: string): void {
  blankIds.add(sessionId)
}

export function isBlankWorkout(sessionId: string): boolean {
  return blankIds.has(sessionId)
}
