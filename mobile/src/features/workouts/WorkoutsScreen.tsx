/**
 * The Workouts screen: a live session, the routine builder and the finish
 * recap. Port of `WorkoutsPageInner` in the web app's src/app/workouts/page.tsx
 * with its hub deep-links (`HubStartFromQuery`, `HubRoutineEditorFromQuery`).
 *
 * Like the web page, it has no browse view of its own: the hub's Training area
 * lists the routines and sends the user here with an intent
 * (`start`, `newRoutine`, `editRoutine`). A visit with nothing to do returns
 * to the hub.
 *
 * Phone-only motion, where the web snaps: the live workout and the routine builder fade in over the
 * "Starting workout…" / "Opening routine…" placeholder they replace.
 *
 * Phone-only: a live workout can be stepped away from. Its back button (and Android's) asks first, then
 * parks the workout and goes back to the hub, which shows it at the top until it is picked back up
 * (see liveWorkout.ts). The edge swipe is off while it is live, so it never happens by accident. A free
 * start opens on the routine chooser (StartChooser) inside the live workout.
 */
import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { AppState, StyleSheet } from "react-native"
import Animated from "react-native-reanimated"

import { getTrackingPeriod } from "@/lib/work-cycle"
import { machineSelectionFromPick } from "@/lib/workouts/machine-selection"
import { findTemplateForPlannedWorkout } from "@/lib/workouts/planned-workout-match"
import { normalizeExerciseKey, summarizeWorkoutProgression } from "@/lib/workouts/progressive-overload"
import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"
import { normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { normalizeTrainingStyle, progressionOverridesForStyle } from "@/lib/workouts/training-style"
import { buildWorkoutRecap, type WorkoutRecap } from "@/lib/workouts/workout-recap"

import { ApiError, apiFetch, apiJson } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { ActiveWorkout } from "~/features/workouts/active/ActiveWorkout"
import {
  clearActiveWorkoutUiState,
  getPreferredSubstitute,
  getRememberedMachine,
  hydrateWorkoutStorage,
} from "~/features/workouts/active/storage"
import {
  migrateTemplateExercise,
  normalizeSessionStatus,
  parseExercises,
  parseTemplateTags,
  sessionSetsFromTemplate,
  templateExerciseToPersist,
  uid,
} from "~/features/workouts/helpers"
import { parkLiveWorkout, useSetLiveWorkout } from "~/features/workouts/liveWorkout"
import { RoutineEditor } from "~/features/workouts/RoutineEditor"
import type { SessionExercise, TemplateExercise, WorkoutSession, WorkoutTemplate } from "~/features/workouts/types"
import { WorkoutCompleteScreen } from "~/features/workouts/WorkoutCompleteScreen"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { colors, sp } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { Button } from "~/ui/Button"
import { enter } from "~/ui/motion"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** What the hub asked for when it opened the screen. */
type Intent =
  | { kind: "start"; id: string }
  | { kind: "new-routine" }
  | { kind: "edit-routine"; id: string }

function one(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value
  return first?.trim() || null
}

const statusOf = (s: WorkoutSession) =>
  String(s.status ?? "")
    .trim()
    .toLowerCase()

export function WorkoutsScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ start?: string; newRoutine?: string; editRoutine?: string }>()
  const logSaved = useLogSaved()
  const setLiveWorkout = useSetLiveWorkout()
  const user = useUser()
  const { activeDate } = useActiveDate()

  const startParam = one(params.start)
  const editParam = one(params.editRoutine)
  const intent: Intent | null = startParam
    ? { kind: "start", id: startParam }
    : one(params.newRoutine)
      ? { kind: "new-routine" }
      : editParam
        ? { kind: "edit-routine", id: editParam }
        : null

  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  /** Hub deep-link: wait until templates load before honoring the intent. */
  const [templatesLoaded, setTemplatesLoaded] = useState(false)
  const [pendingIntent, setPendingIntent] = useState(intent != null)
  const [showRoutineEditor, setShowRoutineEditor] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<WorkoutTemplate | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [startingWorkout, setStartingWorkout] = useState(false)
  /** Template the current active session was started from (for remembering swaps). */
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null)
  const [completion, setCompletion] = useState<{
    sessionName: string
    dateKey: string
    recap: WorkoutRecap
    bodyWeightLb: number | null
  } | null>(null)

  const today = activeDate
  const trainingStyle = normalizeTrainingStyle(user.trainingStyle)
  const trainingSplit = normalizeTrainingSplit(user.trainingSplit)

  const leftRef = useRef(false)
  function goHub() {
    if (leftRef.current) return
    leftRef.current = true
    if (router.canGoBack()) router.back()
    else router.replace("/")
  }

  /* Load once, then answer what the hub asked for. The screen is mounted anew
     for every visit, so the intent it arrived with is the only one it gets. */
  const intentRef = useRef(intent)
  const runIntentRef = useRef<(loaded: WorkoutTemplate[]) => void>(() => {})
  useEffect(() => {
    let cancelled = false
    Promise.all([
      apiJson<unknown>(`/api/workout-sessions?_=${Date.now()}`),
      apiJson<unknown>(`/api/workout-templates?_=${Date.now()}`),
      hydrateWorkoutStorage({ userId: user.id }),
    ])
      .then(([s, t]) => {
        if (cancelled) return
        const loaded = Array.isArray(t) ? (t as WorkoutTemplate[]) : []
        setSessions(Array.isArray(s) ? (s as WorkoutSession[]) : [])
        setTemplates(loaded)
        setTemplatesLoaded(true)
        runIntentRef.current(loaded)
      })
      .catch(() => {
        if (cancelled) return
        setSessions([])
        setTemplates([])
        setTemplatesLoaded(true)
        runIntentRef.current([])
      })
    return () => {
      cancelled = true
    }
  }, [user.id])

  const activeSession = sessions.find((s) => statusOf(s) === "active") ?? null
  const completedSessions = sessions.filter((s) => statusOf(s) === "completed")

  /* Routine the live session belongs to, for remembering swaps on its slots.
     Known directly when launched from a routine here; otherwise (a scheduled
     plan started from the hub, or the app reopened mid-workout) resolved the
     same way the plan was matched to its routine. */
  const sessionTemplateId =
    activeTemplateId ?? (activeSession ? (findTemplateForPlannedWorkout(activeSession, templates)?.id ?? null) : null)

  const trainingPeriod = getTrackingPeriod(activeDate, {
    enabled: user.workCycleEnabled,
    anchorDate: user.workCycleAnchorDate,
    length: user.workCycleLength,
    patternJson: user.workCyclePatternJson,
    goal: user.workoutGoalPerCycle,
  })

  // Idle visits (no session, no editor, nothing asked for) return to the hub.
  useEffect(() => {
    if (!templatesLoaded || startingWorkout) return
    if (activeSession || showRoutineEditor || pendingIntent || completion || startError) return
    goHub()
  })

  /** A routine's movements as a session's: remembered swaps and machines applied, sets for the training style. */
  function sessionExercisesFromTemplate(templateExercises: TemplateExercise[], templateId?: string | null): SessionExercise[] {
    return templateExercises.map((te) => {
      const m = migrateTemplateExercise(te)
      const pref =
        getPreferredSubstitute({ fromName: m.name, templateId, templateExerciseId: m.id }) ||
        (m.preferredSubstituteName
          ? { toName: m.preferredSubstituteName, recentTo: m.recentSubstitutes ?? [m.preferredSubstituteName] }
          : null)
      const useName = pref?.toName && pref.toName.toLowerCase() !== m.name.toLowerCase() ? pref.toName : m.name
      /* No swap: the slot's own machine. Substituted: whatever you last used
         for the replacement movement. */
      const machine =
        useName === m.name
          ? { machineId: m.machineId ?? null, machineName: m.machineName ?? null }
          : machineSelectionFromPick(getRememberedMachine(useName) ?? { machineId: null, machineName: null })
      return {
        id: uid(),
        name: useName,
        notes: m.notes,
        primaryMuscles: m.primaryMuscles,
        machineId: machine.machineId,
        machineName: machine.machineName,
        sets: sessionSetsFromTemplate(m, trainingStyle),
        templateExerciseId: m.id,
        originalName: m.name,
      }
    })
  }

  async function startSession(
    name: string,
    templateExercises?: TemplateExercise[],
    routineCoverUrl?: string | null,
    templateId?: string | null,
  ) {
    setStartError(null)
    const exercises: SessionExercise[] = templateExercises ? sessionExercisesFromTemplate(templateExercises, templateId) : []

    setStartingWorkout(true)
    try {
      const res = await apiFetch(`/api/workout-sessions?_=${Date.now()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          date: today,
          exercises,
          coverImageUrl: routineCoverUrl ?? null,
          supersedeActive: true,
        }),
      })

      const rawText = await res.text()
      if (!res.ok) {
        let msg = `Could not start workout (${res.status})`
        try {
          const err = JSON.parse(rawText) as { error?: string }
          if (typeof err?.error === "string") msg = err.error
        } catch {
          if (rawText) msg = rawText.slice(0, 160)
        }
        setStartError(msg)
        return
      }

      let raw: WorkoutSession
      try {
        raw = JSON.parse(rawText) as WorkoutSession
      } catch {
        setStartError("Invalid response from server.")
        return
      }

      const session = normalizeSessionStatus(raw)
      setActiveTemplateId(templateId ?? null)
      setSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)])
      setLiveWorkout(session)
      void logSaved()
    } catch (e) {
      setStartError(e instanceof Error ? e.message : "Network error. Try again.")
    } finally {
      setStartingWorkout(false)
    }
  }

  function openNewRoutineEditor() {
    setEditingTemplate(null)
    setShowRoutineEditor(true)
  }

  function openEditRoutineEditor(tmpl: WorkoutTemplate) {
    setEditingTemplate(tmpl)
    setShowRoutineEditor(true)
  }

  /** The editor is only ever opened from the hub, so closing it goes back there. */
  function closeRoutineEditor() {
    setShowRoutineEditor(false)
    setEditingTemplate(null)
    goHub()
  }

  function runIntent(loaded: WorkoutTemplate[]) {
    const asked = intentRef.current
    setPendingIntent(false)
    if (!asked) return
    if (asked.kind === "new-routine") {
      openNewRoutineEditor()
      return
    }
    if (asked.kind === "edit-routine") {
      const tmpl = loaded.find((t) => t.id === asked.id)
      if (tmpl) openEditRoutineEditor(tmpl)
      return
    }
    if (asked.id === "free" || asked.id === "empty") {
      void startSession("Workout")
      return
    }
    const tmpl = loaded.find((t) => t.id === asked.id)
    if (tmpl) {
      void startSession(
        tmpl.name,
        parseExercises<TemplateExercise>(tmpl.exercises),
        tmpl.coverImageUrl?.trim() ?? null,
        tmpl.id,
      )
    }
  }
  useEffect(() => {
    runIntentRef.current = runIntent
  })

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Debounced PUT not yet sent: flushed when the app goes to the background or the screen closes. */
  const pendingSaveRef = useRef<{ id: string; body: string } | null>(null)

  function cancelPendingSave() {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const pending = pendingSaveRef.current
    pendingSaveRef.current = null
    return pending
  }

  useEffect(() => {
    const flush = () => {
      const pending = pendingSaveRef.current
      if (!pending) return
      pendingSaveRef.current = null
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      void apiFetch(`/api/workout-sessions/${pending.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: pending.body,
      }).catch(() => {})
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") flush()
    })
    return () => {
      subscription.remove()
      flush()
    }
  }, [])

  function updateActiveSession(
    exercises: SessionExercise[],
    name?: string,
    bodyWeightLb?: number | null,
    coverImageUrl?: string | null,
  ) {
    if (!activeSession) return
    const id = activeSession.id
    setSessions((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              exercises,
              ...(name ? { name } : {}),
              ...(bodyWeightLb !== undefined ? { bodyWeightLb } : {}),
              ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
            }
          : s,
      ),
    )

    const previousBody = pendingSaveRef.current?.id === id ? pendingSaveRef.current.body : null
    const merged = {
      ...(previousBody ? (JSON.parse(previousBody) as Record<string, unknown>) : {}),
      exercises,
      ...(name ? { name } : {}),
      ...(bodyWeightLb !== undefined ? { bodyWeightLb } : {}),
      ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
    }
    pendingSaveRef.current = { id, body: JSON.stringify(merged) }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      const pending = pendingSaveRef.current
      if (!pending) return
      pendingSaveRef.current = null
      apiFetch(`/api/workout-sessions/${pending.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: pending.body,
      }).catch(() => {
        if (!pendingSaveRef.current) pendingSaveRef.current = pending
      })
    }, 800)
  }

  /** The routine chosen on the live workout's start screen fills the session: its movements, name and cover. */
  function applyRoutine(tmpl: WorkoutTemplate) {
    if (!activeSession) return
    const exercises = sessionExercisesFromTemplate(parseExercises<TemplateExercise>(tmpl.exercises), tmpl.id)
    if (exercises.length === 0) return
    setActiveTemplateId(tmpl.id)
    updateActiveSession(exercises, tmpl.name, undefined, tmpl.coverImageUrl?.trim() || null)
  }

  /**
   * Back to the hub with the workout still live: the hub gets this screen's copy of it at once (the save
   * still on its way is sent now), and the guard leaves it be until it is picked back up.
   */
  function leaveLiveWorkout() {
    if (!activeSession) return
    const pending = cancelPendingSave()
    if (pending) {
      void apiFetch(`/api/workout-sessions/${pending.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: pending.body,
      }).catch(() => {})
    }
    setLiveWorkout(activeSession)
    parkLiveWorkout(activeSession.id)
    goHub()
  }

  async function finishActiveSession() {
    if (!activeSession) return
    setStartError(null)
    const unsaved = cancelPendingSave()
    const rearmSave = () => {
      if (unsaved && !pendingSaveRef.current) pendingSaveRef.current = unsaved
    }
    const startMs = new Date(activeSession.startedAt).getTime()
    const duration = Math.round((Date.now() - startMs) / 60000)
    const exercisesPayload = normalizeWorkoutSessionExercises<SessionExercise>(activeSession.exercises)
    const bodyWeightLb = activeSession.bodyWeightLb ?? null

    let res: Response
    try {
      res = await apiFetch(`/api/workout-sessions/${activeSession.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "completed",
          finishedAt: new Date().toISOString(),
          duration,
          exercises: exercisesPayload,
          bodyWeightLb,
        }),
      })
    } catch {
      rearmSave()
      setStartError("Could not finish the workout. Check your connection and try again.")
      return
    }
    if (!res.ok) {
      rearmSave()
      const result = (await res.json().catch(() => ({}))) as { error?: string }
      setStartError(result.error || "Could not finish the workout. Try again.")
      return
    }

    const updated = (await res.json()) as WorkoutSession
    clearActiveWorkoutUiState(activeSession.id)
    const previous = completedSessions
      .filter((s) => s.id !== activeSession.id)
      .map((s) => ({ exercises: normalizeWorkoutSessionExercises<SessionExercise>(s.exercises) }))
    setCompletion({
      sessionName: activeSession.name?.trim() || "Workout",
      dateKey: String(updated.date ?? activeSession.date).slice(0, 10),
      recap: buildWorkoutRecap({ exercises: exercisesPayload, previous, durationMin: duration }),
      bodyWeightLb,
    })
    setSessions((prev) => prev.map((s) => (s.id === activeSession.id ? updated : s)))
    setLiveWorkout(null)
    try {
      const styleOverride = progressionOverridesForStyle(trainingStyle)
      const styleOverrides = styleOverride
        ? new Map(exercisesPayload.map((exercise) => [normalizeExerciseKey(exercise.name), styleOverride]))
        : undefined
      const summary = summarizeWorkoutProgression(updated, completedSessions, styleOverrides)
      await apiFetch("/api/workout-progression", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: updated.id, summary }),
      })
    } catch {
      /* Summary is best-effort; never block finishing the workout. */
    }
    setActiveTemplateId(null)
    void logSaved()
  }

  async function discardActiveSession() {
    if (!activeSession) return
    setStartError(null)
    const unsaved = cancelPendingSave()
    const rearmSave = () => {
      if (unsaved && !pendingSaveRef.current) pendingSaveRef.current = unsaved
    }
    let res: Response
    try {
      res = await apiFetch(`/api/workout-sessions/${activeSession.id}`, { method: "DELETE" })
    } catch {
      rearmSave()
      setStartError("Could not discard the workout. Check your connection and try again.")
      return
    }
    if (!res.ok) {
      rearmSave()
      const result = (await res.json().catch(() => ({}))) as { error?: string }
      setStartError(result.error || "Could not discard the workout. Try again.")
      return
    }
    clearActiveWorkoutUiState(activeSession.id)
    setSessions((prev) => prev.filter((s) => s.id !== activeSession.id))
    setLiveWorkout(null)
    setActiveTemplateId(null)
    void logSaved()
    goHub()
  }

  async function saveTemplate(
    name: string,
    exercises: TemplateExercise[],
    id?: string,
    coverImageUrl?: string | null,
    tags: string[] = [],
  ): Promise<boolean> {
    const payload = {
      ...(id ? { id } : {}),
      name,
      exercises,
      coverImageUrl: coverImageUrl ?? null,
      tags: [...tags],
    }
    try {
      const row = await apiJson<WorkoutTemplate>("/api/workout-templates", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!row || typeof row.id !== "string") return false
      setTemplates((prev) => (id ? prev.map((t) => (t.id === id ? row : t)) : [...prev, row]))
      // The hub's routine list is a cached query: let it pick the change up.
      void logSaved()
      return true
    } catch (e) {
      if (!(e instanceof ApiError)) console.error("[saveTemplate]", e)
      return false
    }
  }

  async function deleteTemplate(id: string): Promise<boolean> {
    try {
      await apiJson(`/api/workout-templates?id=${encodeURIComponent(id)}`, { method: "DELETE" })
      setTemplates((prev) => prev.filter((t) => t.id !== id))
      void logSaved()
      return true
    } catch (e) {
      if (!(e instanceof ApiError)) console.error("[deleteTemplate]", e)
      return false
    }
  }

  async function rememberTemplateSubstitution(input: { templateExerciseId?: string; fromName: string; toName: string }) {
    if (!sessionTemplateId || !input.templateExerciseId) return
    const tmpl = templates.find((t) => t.id === sessionTemplateId)
    if (!tmpl) return
    const exs = parseExercises<TemplateExercise>(tmpl.exercises).map((raw) => {
      const m = migrateTemplateExercise(raw)
      if (m.id !== input.templateExerciseId) return templateExerciseToPersist(m)
      const recent = [
        input.toName,
        ...(m.recentSubstitutes ?? []).filter((n) => n.toLowerCase() !== input.toName.toLowerCase()),
      ].slice(0, 6)
      return templateExerciseToPersist({ ...m, preferredSubstituteName: input.toName, recentSubstitutes: recent })
    })
    await saveTemplate(tmpl.name, exs, tmpl.id, tmpl.coverImageUrl ?? null, parseTemplateTags(tmpl.tags))
  }

  if (showRoutineEditor) {
    return (
      <Animated.View entering={enter.fade} style={styles.fill}>
        <RoutineEditor
          // A different routine is a different form.
          key={editingTemplate?.id ?? "new"}
          onClose={closeRoutineEditor}
          initial={editingTemplate}
          onSave={saveTemplate}
          onDelete={deleteTemplate}
          existingRoutines={templates}
          historySessions={completedSessions}
        />
      </Animated.View>
    )
  }

  if (completion) {
    return (
      <WorkoutCompleteScreen
        sessionName={completion.sessionName}
        dateKey={completion.dateKey}
        recap={completion.recap}
        bodyWeightLb={completion.bodyWeightLb}
        onDone={goHub}
        // The session is over, so the journal takes this screen's place: back from it lands on the hub.
        onOpenJournal={() => router.replace("/journal")}
      />
    )
  }

  if (activeSession) {
    return (
      <Animated.View entering={enter.fade} style={styles.live}>
        {/* No edge swipe while it is live: stepping away goes through the workout's own back button. */}
        <Stack.Screen options={{ gestureEnabled: false }} />
        <AppBackground />
        <ActiveWorkout
          session={activeSession}
          onUpdate={updateActiveSession}
          onFinish={finishActiveSession}
          onDiscard={discardActiveSession}
          onLeave={leaveLiveWorkout}
          routines={templates}
          onPickRoutine={applyRoutine}
          actionError={startError}
          previousSessions={completedSessions}
          templateId={sessionTemplateId}
          onRememberSubstitution={(input) => {
            void rememberTemplateSubstitution(input)
          }}
          weekStart={trainingPeriod.startDate}
          weekEnd={trainingPeriod.endDate}
          trainingStyle={trainingStyle}
          trainingSplit={trainingSplit}
        />
      </Animated.View>
    )
  }

  const opening = intent != null && intent.kind !== "start" && !startingWorkout
  return (
    <Screen title="Workouts" scroll={false} contentStyle={styles.center}>
      {startError ? (
        <>
          <T v="sm" c={colors.destructive} accessibilityRole="alert" style={styles.message}>
            {startError}
          </T>
          <Button variant="outline" onPress={goHub}>
            Back to hub
          </Button>
        </>
      ) : startingWorkout || pendingIntent ? (
        <T v="sm" c={colors.mutedForeground} style={styles.message}>
          {opening ? "Opening routine…" : "Starting workout…"}
        </T>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  live: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: "center", justifyContent: "center", gap: sp(3), paddingHorizontal: sp(4), paddingBottom: sp(24) },
  message: { textAlign: "center" },
})
