/**
 * How the Training area hands a workout over to the Workouts screen, as the
 * web hub does (`goStartRoutine`, `goStartFreeForm`, `goStartPlannedSession`
 * in HubExpandPanels.tsx; `NEW_ROUTINE_HREF`, `editRoutineHref` in
 * HubRoutinesSection.tsx). The web's query string is the route's params here.
 */
import { useRouter } from "expo-router"
import { useState } from "react"

import { ApiError } from "~/api/client"
import { apiSend, useLogSaved } from "~/data/query"

/** A control that leads to the Workouts screen. */
export type WorkoutAction =
  | { kind: "start-free" }
  /** A session scheduled for the day: `sessionId` is the planned WorkoutSession. */
  | { kind: "start-planned"; sessionId: string }
  | { kind: "start-routine"; templateId: string }
  | { kind: "new-routine" }
  | { kind: "edit-routine"; templateId: string }

export function useWorkoutHandoff() {
  const router = useRouter()
  const logSaved = useLogSaved()
  /** `planned:<id>` while a scheduled session is being made live (the web's `startingId`). */
  const [startingId, setStartingId] = useState<string | null>(null)
  const [plannedStartError, setPlannedStartError] = useState<string | null>(null)

  async function startPlanned(sessionId: string) {
    setStartingId(`planned:${sessionId}`)
    setPlannedStartError(null)
    try {
      await apiSend("PUT", `/api/workout-sessions/${encodeURIComponent(sessionId)}`, {
        status: "active",
        startedAt: new Date().toISOString(),
        supersedeActive: true,
      })
      void logSaved()
      // The screen finds the session that is now live.
      router.push("/workouts")
    } catch (error) {
      setPlannedStartError(
        error instanceof ApiError && error.status !== 0 ? error.message : "Could not start the scheduled workout.",
      )
    } finally {
      setStartingId(null)
    }
  }

  function run(action: WorkoutAction) {
    if (startingId != null) return
    switch (action.kind) {
      case "start-free":
        router.push({ pathname: "/workouts", params: { start: "free" } })
        return
      case "start-routine":
        router.push({ pathname: "/workouts", params: { start: action.templateId } })
        return
      case "start-planned":
        void startPlanned(action.sessionId)
        return
      case "new-routine":
        router.push({ pathname: "/workouts", params: { newRoutine: "1" } })
        return
      case "edit-routine":
        router.push({ pathname: "/workouts", params: { editRoutine: action.templateId } })
        return
    }
  }

  return { run, startingId, plannedStartError }
}
