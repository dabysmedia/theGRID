/**
 * How the Training area hands a workout over to the Workouts screen, as the
 * web hub does (`goStartRoutine`, `goStartFreeForm`, `goStartPlannedSession`
 * in HubExpandPanels.tsx; `NEW_ROUTINE_HREF`, `editRoutineHref` in
 * HubRoutinesSection.tsx). The web's query string is the route's params here.
 *
 * Phone-only: `start` is the one Start the area shows. It picks the day's
 * scheduled session when there is one, and otherwise opens a free workout on
 * its routine chooser. While a workout is live every start resumes it instead,
 * so a stray tap never sets the live one aside.
 */
import { useRouter } from "expo-router"
import { useState } from "react"

import { ApiError } from "~/api/client"
import { apiSend, useLogSaved } from "~/data/query"
import { useLiveWorkout } from "~/features/workouts/liveWorkout"

/** A control that leads to the Workouts screen. */
export type WorkoutAction =
  /** The area's Start: the scheduled session (`plannedSessionId`) when there is one, else the routine chooser. */
  | { kind: "start"; plannedSessionId: string | null }
  | { kind: "start-free" }
  /** A session scheduled for the day: `sessionId` is the planned WorkoutSession. */
  | { kind: "start-planned"; sessionId: string }
  | { kind: "start-routine"; templateId: string }
  | { kind: "new-routine" }
  | { kind: "edit-routine"; templateId: string }

export function useWorkoutHandoff() {
  const router = useRouter()
  const logSaved = useLogSaved()
  const live = useLiveWorkout()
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
    // A live workout is resumed, never replaced.
    if (live && (action.kind === "start" || action.kind === "start-free" || action.kind === "start-routine" || action.kind === "start-planned")) {
      router.push("/workouts")
      return
    }
    switch (action.kind) {
      case "start":
        if (action.plannedSessionId) void startPlanned(action.plannedSessionId)
        else router.push({ pathname: "/workouts", params: { start: "free" } })
        return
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

  return { run, startingId, plannedStartError, live: live != null }
}
