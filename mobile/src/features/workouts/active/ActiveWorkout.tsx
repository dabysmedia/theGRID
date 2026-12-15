/**
 * The live workout: the web app's `ActiveWorkout` (src/app/workouts/page.tsx). One movement at a time with its
 * set table, the rest timer that folds up from the bottom, the workout, exercise and rest sheets, and the
 * finish / discard confirmation. It fills whatever it is mounted in and keeps clear of the safe areas itself.
 *
 * Motion follows the web: movements leave left and arrive from the right (`workout-card-exit` / `-enter`), a
 * finished one pops a tick as it goes (`workout-complete-pop`), the progress rail fills and lifts the movement
 * on screen. Phone-only, where the web snaps: the set table and the movement overview cross-fade, content
 * under the table glides as sets come and go, and the dialogs stay on screen while they close.
 *
 * Phone-only: a back button at the head of the screen steps away to the hub with the workout still live,
 * after a confirm (an empty workout, with nothing to lose, is simply dropped). A workout started with no
 * movements opens on the routine chooser (StartChooser) instead of the web's focus picker.
 */
import { plateCalcPrefillWeight } from "@/lib/plate-calculator"
import { DEFAULT_WORKOUT_REST, type WorkoutRestConfig } from "@/lib/workout-rest-config"
import { deferExercise } from "@/lib/workouts/active-queue"
import { inferPickerGroupsFromText, pickerGroupsForFocus } from "@/lib/workouts/exercise-picker"
import {
  defaultFreeFormSets,
  freeFormWorkoutName,
  previousFocusWorkoutExercises,
  recommendFreeFormWorkout,
  type WorkoutFocus,
} from "@/lib/workouts/free-form-recommender"
import { machineLabel } from "@/lib/workouts/machine-brands"
import {
  exerciseMachineKey,
  machineSelectionFromPick,
  supportsMachineSelection,
  type MachineSelection,
} from "@/lib/workouts/machine-selection"
import type { PoSession } from "@/lib/workouts/progressive-overload"
import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"
import { swapSessionExercise } from "@/lib/workouts/slot-substitution"
import { trainingSplitFocuses, type TrainingSplit } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, type TrainingStyle } from "@/lib/workouts/training-style"
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake"
import {
  ArrowLeftRight,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Ellipsis,
  House,
  Flag,
  ListOrdered,
  Plus,
  SkipForward,
  Timer,
  Trash2,
} from "lucide-react-native"
import { useEffect, useId, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react"
import { BackHandler, Keyboard, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, {
  Easing,
  interpolateColor,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { apiJson } from "~/api/client"
import { isBlankWorkout, markBlankWorkout } from "~/features/workouts/liveWorkout"
import type { ExerciseSet, PickedExercise, SessionExercise, WorkoutSession, WorkoutTemplate } from "~/features/workouts/types"
import { useSession } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

import { cssEaseOut, TintLayer, useLinger, useToggle, type Tint } from "../motion"

import { Coach, CoachWhy, type SetEffortPatch } from "./Coach"
import { loadExerciseLibrary } from "./exerciseLibrary"
import { ExercisePicker } from "./ExercisePicker"
import {
  applyCoachPlan,
  completedVolume,
  formatRestCountdown,
  formatTimer,
  formatVolumeLb,
  getActiveWorkoutQueue,
  goalWeightToLb,
  isExerciseComplete,
  REST_PRESETS,
  SET_TYPES,
  uid,
} from "./helpers"
import { MachineBrandMark } from "./MachineBrandMark"
import { MachinePicker } from "./MachinePicker"
import { MovementComplete } from "./MovementComplete"
import { MuscleLoadWidget } from "./MuscleLoadWidget"
import { PlateCalculator } from "./PlateCalculator"
import { RestDock } from "./RestDock"
import { SetTable, type EffortFlags, type NumberInput } from "./SetRows"
import { BlankStart, StartChooser } from "./StartChooser"
import {
  getRecentSubstitutes,
  getRememberedMachine,
  hydrateWorkoutStorage,
  loadActiveWorkoutUiState,
  loadProgressionPrefs,
  loadWorkoutRestConfig,
  readAppPreferences,
  rememberMachineSelection,
  rememberSubstitution,
  saveActiveWorkoutUiState,
  saveWorkoutRestConfig,
} from "./storage"
import {
  AwDialog,
  AwSheet,
  BarbellIcon,
  Cta,
  ctaSurface,
  DialogButton,
  lime,
  primary,
  Rise,
  SheetRow,
  Spinner,
  StatusDot,
  SURFACE,
  SwitchTrack,
  useElapsedSeconds,
  useKeyboardHeight,
} from "./ui"

export type ActiveWorkoutProps = {
  session: WorkoutSession
  onUpdate: (exercises: SessionExercise[], name?: string, bodyWeightLb?: number | null) => void
  onFinish: () => Promise<void>
  onDiscard: () => Promise<void>
  /** Back to the hub with the workout still live. */
  onLeave: () => void
  /** Saved routines, offered when the workout starts with no movements. */
  routines: WorkoutTemplate[]
  /** A routine chosen there: the session takes its movements, name and cover. */
  onPickRoutine: (routine: WorkoutTemplate) => void
  actionError?: string | null
  previousSessions: WorkoutSession[]
  templateId?: string | null
  onRememberSubstitution?: (input: { templateExerciseId?: string; fromName: string; toName: string }) => void
  weekStart: string
  weekEnd: string
  trainingStyle: TrainingStyle
  trainingSplit: TrainingSplit
}

const AMBER_100 = "#fef3c7"
const AMBER_400 = "#fbbf24"
const RED_400 = "#f87171"
const RED_300 = "#fca5a5"
const KEEP_AWAKE_TAG = "active-workout"
/** How long a dialog stays mounted after it is dismissed: its 180ms close, and a frame or two. */
const DIALOG_LINGER_MS = 240

type CardPhase = "idle" | "out" | "in" | "celebrate"

/**
 * Loads what the workout remembers on this device (rest timer, machines, swaps, where this session was left)
 * before the live view mounts, since the phone's storage is read asynchronously.
 */
export function ActiveWorkout(props: ActiveWorkoutProps) {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const sessionId = props.session.id
  const [readyFor, setReadyFor] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const done = () => {
      if (live) setReadyFor(sessionId)
    }
    hydrateWorkoutStorage({ sessionId, userId }).then(done, done)
    return () => {
      live = false
    }
  }, [sessionId, userId])

  if (readyFor !== sessionId) return <View style={styles.root} />
  return <LiveWorkout key={sessionId} {...props} userId={userId} />
}

function LiveWorkout({
  session,
  onUpdate,
  onFinish,
  onDiscard,
  onLeave,
  routines,
  onPickRoutine,
  actionError,
  previousSessions,
  templateId,
  onRememberSubstitution,
  weekStart,
  weekEnd,
  trainingStyle,
  trainingSplit,
  userId,
}: ActiveWorkoutProps & { userId: string | null }) {
  const { activeDate } = useActiveDate()
  const insets = useSafeAreaInsets()
  const windowSize = useWindowDimensions()
  const glowId = useId()

  // Settings → App experience: keep the screen on between sets, and whether taps buzz.
  const [appPrefs] = useState(() => readAppPreferences(userId))
  const buzz = (kind: Parameters<typeof haptic>[0]) => {
    if (appPrefs.haptics) haptic(kind)
  }
  useEffect(() => {
    if (!appPrefs.keepAwake) return
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {})
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
    }
  }, [appPrefs.keepAwake])

  const exercises = normalizeWorkoutSessionExercises<SessionExercise>(session.exercises)
  const exercisesRef = useRef(exercises)
  useEffect(() => {
    exercisesRef.current = exercises
  })

  // Where this session was left on this device (the web restores the same from localStorage).
  const [saved] = useState(() => loadActiveWorkoutUiState(session.id))

  const [showPicker, setShowPicker] = useState(false)
  const [confirmEndAction, setConfirmEndAction] = useState<null | "discard" | "finish">(null)
  const [ending, setEnding] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [overviewOpen, setOverviewOpen] = useState(false)
  const [exerciseMenuOpen, setExerciseMenuOpen] = useState(false)
  const [removeArmed, setRemoveArmed] = useState(false)
  /** Movement the lifter jumped to from the overview; overrides the queue until cleared. */
  const [pinnedExerciseId, setPinnedExerciseId] = useState<string | null>(() =>
    saved?.pinned && exercises.some((e) => e.id === saved.pinned) ? saved.pinned : null,
  )
  const [lastLoggedSetId, setLastLoggedSetId] = useState<string | null>(null)
  /** Hard set whose row is asking "how hard was that?" before it's logged. */
  const [effortTarget, setEffortTarget] = useState<{ exId: string; setId: string } | null>(null)
  const [effortFlags, setEffortFlags] = useState<EffortFlags>({ technique: false, pain: false })
  const [restFlash, setRestFlash] = useState(false)
  const restFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [freeFormSplit, setFreeFormSplit] = useState<WorkoutFocus | null>(null)
  /** Chose "Empty workout" on the start screen: it waits for a first movement instead of asking again. */
  const [blank, setBlank] = useState(() => isBlankWorkout(session.id))
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [freeFormBusy, setFreeFormBusy] = useState(false)
  const [freeFormError, setFreeFormError] = useState<string | null>(null)
  const [restConfig, setRestConfig] = useState<WorkoutRestConfig>(() => loadWorkoutRestConfig())
  const [restEndsAt, setRestEndsAt] = useState<number | null>(() =>
    saved?.restEndsAt != null && saved.restEndsAt > Date.now() ? saved.restEndsAt : null,
  )
  /** Total seconds for the current rest (config at start, +15s bumps this): drives the progress bar. */
  const [restTotalSec, setRestTotalSec] = useState(() => saved?.restTotalSec ?? DEFAULT_WORKOUT_REST.seconds)
  const [restSheetOpen, setRestSheetOpen] = useState(false)
  const [swapExerciseId, setSwapExerciseId] = useState<string | null>(null)
  const [skippedExerciseIds, setSkippedExerciseIds] = useState<string[]>(() =>
    saved ? saved.skipped.filter((id) => exercises.some((e) => e.id === id)) : [],
  )
  /** Movements whose completion overview the user has acknowledged with "Continue". */
  const [ackedSummaryIds, setAckedSummaryIds] = useState<Set<string>>(
    // Movements already fully complete when the session loads (e.g. reopening) skip the overview.
    () => new Set([...exercises.filter(isExerciseComplete).map((e) => e.id), ...(saved?.acked ?? [])]),
  )
  /** Movement whose sets are being edited from the completion overview. */
  const [summaryEditExId, setSummaryEditExId] = useState<string | null>(null)
  const [displayedExerciseId, setDisplayedExerciseId] = useState<string | null>(null)
  const [cardPhase, setCardPhase] = useState<CardPhase>("idle")
  const cardTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const weighInPrefilled = useRef(false)
  const [plateCalcTarget, setPlateCalcTarget] = useState<{
    exId: string
    setId: string | null
    weight: number | null
  } | null>(null)
  const [machinePickerExId, setMachinePickerExId] = useState<string | null>(null)
  /** Pre-filled by the coach: muted until the user edits weight or reps. */
  const [ghostSetIds, setGhostSetIds] = useState<Set<string>>(() => new Set(saved?.ghost ?? []))
  const [touchedSetIds] = useState(() => new Set<string>(saved?.touched ?? []))
  const [coachWhyOpen, setCoachWhyOpen] = useState(false)
  /** Bumped when the coach's stored preferences change, so the coach reads them again. */
  const [, setPrefsRev] = useState(0)

  /* ── Where it sits on screen: safe areas and the keyboard ── */

  const rootRef = useRef<ComponentRef<typeof View>>(null)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollY = useRef(0)
  const focusedInput = useRef<NumberInput | null>(null)
  const [frame, setFrame] = useState({ top: 0, bottom: 0 })
  const keyboardHeight = useKeyboardHeight()
  const measureFrame = () => {
    rootRef.current?.measureInWindow((_x, y, _width, height) => {
      const next = { top: Math.round(y), bottom: Math.round(windowSize.height - y - height) }
      setFrame((current) => (current.top === next.top && current.bottom === next.bottom ? current : next))
    })
  }
  const topInset = Math.max(0, insets.top - frame.top)
  const bottomInset = Math.max(0, insets.bottom - frame.bottom)
  // How much of this view the keyboard covers (none where the window itself shrinks for it).
  const keyboardCover = Math.max(0, keyboardHeight - frame.bottom)

  const revealField = () => {
    const input = focusedInput.current
    if (!input || keyboardHeight <= 0) return
    input.measureInWindow((_x, y, _width, height) => {
      const overlap = y + height - (windowSize.height - keyboardHeight - sp(4))
      if (overlap > 0) scrollRef.current?.scrollTo({ y: scrollY.current + overlap, animated: true })
    })
  }
  useEffect(() => {
    if (keyboardHeight <= 0) return
    const timer = setTimeout(revealField, 80)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the keyboard arrives or resizes
  }, [keyboardHeight])

  /* ── Timers ── */

  useEffect(() => {
    if (restEndsAt == null) return
    const id = setInterval(() => {
      if (Date.now() < restEndsAt) return
      setRestEndsAt(null)
      setRestFlash(true)
      if (appPrefs.haptics) haptic("medium")
      if (restFlashTimer.current != null) clearTimeout(restFlashTimer.current)
      restFlashTimer.current = setTimeout(() => setRestFlash(false), 2600)
    }, 250)
    return () => clearInterval(id)
  }, [restEndsAt, appPrefs.haptics])

  useEffect(() => {
    return () => {
      if (cardTimer.current != null) clearTimeout(cardTimer.current)
      if (restFlashTimer.current != null) clearTimeout(restFlashTimer.current)
    }
  }, [])

  /* ── Body weight: take today's weigh-in once when the session has none ── */

  useEffect(() => {
    if (weighInPrefilled.current) return
    if (session.bodyWeightLb != null && Number.isFinite(session.bodyWeightLb)) return
    let cancelled = false
    apiJson<{ latestEntry?: { value: number } | null; unit?: string }>(
      `/api/weigh-in?d=${encodeURIComponent(activeDate)}`,
    )
      .then((data) => {
        if (cancelled || weighInPrefilled.current) return
        const value = data.latestEntry?.value
        if (value == null || !Number.isFinite(value)) return
        const lb = goalWeightToLb(value, data.unit)
        if (!Number.isFinite(lb) || lb <= 0) return
        weighInPrefilled.current = true
        onUpdate(exercisesRef.current, undefined, Math.round(lb * 10) / 10)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onUpdate is a new function each render
  }, [session.id, session.bodyWeightLb, activeDate])

  /**
   * Most recent completed session wins per movement. Indexed twice: by movement + machine (so switching
   * machines shows that machine's own numbers and never mixes weight stacks) and by movement alone (so
   * movements logged before machines existed, or without one, keep their original behaviour).
   */
  const previousIndex = useMemo(() => {
    const byKey = new Map<string, ExerciseSet[]>()
    const byName = new Map<string, ExerciseSet[]>()
    const completed = previousSessions
      .filter((s) => s.status === "completed" && s.id !== session.id)
      .sort(
        (a, b) =>
          new Date(b.finishedAt ?? b.startedAt).getTime() - new Date(a.finishedAt ?? a.startedAt).getTime(),
      )
    for (const s of completed) {
      for (const ex of normalizeWorkoutSessionExercises<SessionExercise>(s.exercises)) {
        const nameKey = ex.name.toLowerCase()
        // Full set history (not only checkbox-completed) for progressive overload.
        if (!byName.has(nameKey)) byName.set(nameKey, ex.sets)
        const machineKey = exerciseMachineKey(ex.name, ex.machineId, ex.machineName)
        if (!byKey.has(machineKey)) byKey.set(machineKey, ex.sets)
      }
    }
    return { byKey, byName }
  }, [previousSessions, session.id])

  const prevSetsFor = useMemo(() => {
    return (ex: SessionExercise): ExerciseSet[] | undefined => {
      const exact = previousIndex.byKey.get(exerciseMachineKey(ex.name, ex.machineId, ex.machineName))
      if (exact) return exact
      // A machine was chosen: only that machine's history is comparable.
      if (ex.machineId) return undefined
      return (
        previousIndex.byName.get(ex.name.toLowerCase()) ??
        (ex.originalName ? previousIndex.byName.get(ex.originalName.toLowerCase()) : undefined)
      )
    }
  }, [previousIndex])

  /* ── Remember where the session is, so leaving and coming back lands on the same spot ── */

  const uiStateArmed = useRef(false)
  useEffect(() => {
    if (!uiStateArmed.current) {
      uiStateArmed.current = true
      return
    }
    saveActiveWorkoutUiState(session.id, {
      skipped: skippedExerciseIds,
      acked: [...ackedSummaryIds],
      pinned: pinnedExerciseId,
      restEndsAt,
      restTotalSec,
      touched: [...touchedSetIds],
      ghost: [...ghostSetIds],
    })
  }, [
    session.id,
    session.exercises,
    skippedExerciseIds,
    ackedSummaryIds,
    pinnedExerciseId,
    restEndsAt,
    restTotalSec,
    ghostSetIds,
    touchedSetIds,
  ])

  /* ── The coach sets the table: machine defaults, then a target for every un-logged set ── */

  const exerciseCount = exercises.length
  const setCountSig = exercises.reduce((n, ex) => n + ex.sets.length, 0)
  // Re-plan when a machine changes: the prefill for the new machine is not the old one's.
  const machineSig = exercises.map((ex) => `${ex.id}:${ex.machineId ?? ""}:${ex.machineName ?? ""}`).join("|")
  // Latched so an explicit "No specific machine" is never fought.
  const machineDefaultsApplied = useRef(false)

  useEffect(() => {
    const base = normalizeWorkoutSessionExercises<SessionExercise>(session.exercises)
    const shouldApplyDefaults = !machineDefaultsApplied.current && base.length > 0
    if (shouldApplyDefaults) machineDefaultsApplied.current = true
    const list = shouldApplyDefaults
      ? base.map((ex) => {
          if (ex.machineId || ex.machineName) return ex
          if (!supportsMachineSelection(ex)) return ex
          const remembered = getRememberedMachine(ex.name)
          if (!remembered?.machineId) return ex
          return { ...ex, machineId: remembered.machineId, machineName: remembered.machineName }
        })
      : base

    const { updated, ghost } = applyCoachPlan(list, {
      sessions: previousSessions as unknown as PoSession[],
      sessionId: session.id,
      trainingStyle,
      prefs: loadProgressionPrefs(),
      prevSets: prevSetsFor,
      touched: touchedSetIds,
    })
    const changed = updated.some(
      (ex, ei) =>
        ex.machineId !== base[ei].machineId ||
        ex.machineName !== base[ei].machineName ||
        ex.sets.some((s, si) => s.weight !== base[ei].sets[si].weight || s.reps !== base[ei].sets[si].reps),
    )
    if (!changed) return
    setGhostSetIds((prev) => new Set([...prev, ...ghost]))
    onUpdate(updated)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not on every keystroke; onUpdate changes each render
  }, [session.id, prevSetsFor, trainingStyle, exerciseCount, setCountSig, machineSig])

  /* ── Actions ── */

  function newSets(count: number): ExerciseSet[] {
    return defaultFreeFormSets(count).map((s) => ({ ...s, id: uid() }))
  }

  function addExercise(picked: PickedExercise) {
    const setTarget = TRAINING_STYLE_DEFINITIONS[trainingStyle].workingSetTarget ?? 1
    const machine = machineSelectionFromPick(getRememberedMachine(picked.name) ?? { machineId: null, machineName: null })
    onUpdate([
      ...exercises,
      {
        id: uid(),
        name: picked.name,
        notes: "",
        primaryMuscles: picked.primaryMuscles,
        secondaryMuscles: picked.secondaryMuscles,
        category: picked.category,
        machineId: machine.machineId,
        machineName: machine.machineName,
        sets: newSets(setTarget),
      },
    ])
  }

  async function generateFreeFormWorkout(focus: WorkoutFocus) {
    if (freeFormBusy) return
    setFreeFormBusy(true)
    setFreeFormError(null)
    setFreeFormSplit(focus)
    const focusDefinition = trainingSplitFocuses(trainingSplit).find((option) => option.id === focus)
    const workoutName = freeFormWorkoutName(focusDefinition?.label ?? "Free-form")
    const toSessionExercise = (r: {
      name: string
      primaryMuscles: SessionExercise["primaryMuscles"]
      secondaryMuscles: SessionExercise["secondaryMuscles"]
      category: string
    }): SessionExercise => ({
      id: uid(),
      name: r.name,
      notes: "",
      primaryMuscles: r.primaryMuscles,
      secondaryMuscles: r.secondaryMuscles,
      category: r.category,
      ...machineSelectionFromPick(getRememberedMachine(r.name) ?? { machineId: null, machineName: null }),
      sets: newSets(TRAINING_STYLE_DEFINITIONS[trainingStyle].workingSetTarget ?? 3),
    })
    try {
      // Repeat the exact exercise list from the most recent completed workout for this focus, if there is one.
      const repeat = focusDefinition
        ? previousFocusWorkoutExercises(previousSessions, focusDefinition.label, {
            excludeSessionId: session.id,
            focus,
          })
        : null
      if (repeat) {
        onUpdate(repeat.map(toSessionExercise), workoutName)
        return
      }
      const { exercises: library } = await loadExerciseLibrary()
      const recs = recommendFreeFormWorkout({
        library,
        sessions: previousSessions,
        split: focus === "lower" || focus === "legs" ? "lower" : "upper",
        focus,
        weekStart,
        weekEnd,
        count: 5,
      })
      if (recs.length === 0) {
        setFreeFormError("Couldn’t build a session from your library — add exercises manually.")
        return
      }
      onUpdate(recs.map(toSessionExercise), workoutName)
    } catch {
      setFreeFormError("Something went wrong building this workout. Try again.")
    } finally {
      setFreeFormBusy(false)
    }
  }

  function swapExercise(exId: string, picked: PickedExercise) {
    const current = exercises.find((item) => item.id === exId)
    const fromName = current?.originalName || current?.name || ""
    const newExId = uid()
    const updated = swapSessionExercise(exercises, exId, picked, {
      newId: newExId,
      makeSetId: uid,
      machine: machineSelectionFromPick(getRememberedMachine(picked.name) ?? { machineId: null, machineName: null }),
    })
    setDisplayedExerciseId(newExId)
    if (fromName && picked.name && fromName.toLowerCase() !== picked.name.toLowerCase()) {
      rememberSubstitution({
        fromName,
        toName: picked.name,
        templateId,
        templateExerciseId: current?.templateExerciseId,
      })
      onRememberSubstitution?.({ templateExerciseId: current?.templateExerciseId, fromName, toName: picked.name })
    }
    onUpdate(updated)
  }

  /**
   * Attach a machine to a movement (or clear it). Switching machines wipes the un-logged rows so the coach can
   * prefill the new machine's own weight. Completed sets are kept as logged, because they really were performed.
   */
  function setExerciseMachine(exId: string, selection: MachineSelection) {
    const next = machineSelectionFromPick(selection)
    const target = exercises.find((item) => item.id === exId)
    if (!target) return
    if ((target.machineId ?? null) === next.machineId && (target.machineName ?? null) === next.machineName) return
    rememberMachineSelection({ exerciseName: target.name, machineId: next.machineId, machineName: next.machineName })
    const clearedIds = new Set<string>()
    const updated = exercises.map((item) => {
      if (item.id !== exId) return item
      return {
        ...item,
        machineId: next.machineId,
        machineName: next.machineName,
        sets: item.sets.map((s) => {
          if (s.completed) return s
          clearedIds.add(s.id)
          return { ...s, weight: null, reps: null }
        }),
      }
    })
    for (const id of clearedIds) touchedSetIds.delete(id)
    if (clearedIds.size > 0) {
      setGhostSetIds((prev) => {
        const copy = new Set(prev)
        for (const id of clearedIds) copy.delete(id)
        return copy
      })
    }
    onUpdate(updated)
  }

  function removeExercise(exId: string) {
    setSkippedExerciseIds((prev) => prev.filter((id) => id !== exId))
    setPinnedExerciseId((cur) => (cur === exId ? null : cur))
    onUpdate(exercises.filter((e) => e.id !== exId))
  }

  function skipExercise(exId: string) {
    setPinnedExerciseId((cur) => (cur === exId ? null : cur))
    setSkippedExerciseIds((prev) => deferExercise(prev, exId))
  }

  function jumpToExercise(exId: string) {
    const target = exercises.find((e) => e.id === exId)
    if (!target) return
    const showing = exercises.find((e) => e.id === displayedExerciseId) ?? null
    setAckedSummaryIds((prev) => {
      const next = new Set(prev)
      if (isExerciseComplete(target)) next.add(exId)
      // Navigating away is an explicit choice: don't hold on the summary.
      if (showing && isExerciseComplete(showing)) next.add(showing.id)
      return next
    })
    setSummaryEditExId(null)
    setPinnedExerciseId(exId === queue.current?.id ? null : exId)
    setOverviewOpen(false)
  }

  function addSet(exId: string) {
    onUpdate(
      exercises.map((item) => {
        if (item.id !== exId) return item
        const lastSet = item.sets[item.sets.length - 1]
        return {
          ...item,
          sets: [
            ...item.sets,
            {
              id: uid(),
              setNumber: item.sets.length + 1,
              weight: lastSet?.weight ?? null,
              reps: lastSet?.reps ?? null,
              type: "working" as const,
              completed: false,
            },
          ],
        }
      }),
    )
  }

  function removeSet(exId: string, setId: string) {
    const target = exercises.find((item) => item.id === exId)
    if (!target || target.sets.length <= 1) return
    buzz("light")
    onUpdate(
      exercises.map((item) => {
        if (item.id !== exId) return item
        return { ...item, sets: item.sets.filter((s) => s.id !== setId).map((s, i) => ({ ...s, setNumber: i + 1 })) }
      }),
    )
  }

  function clearGhost(ids: string[]) {
    for (const id of ids) touchedSetIds.add(id)
    setGhostSetIds((prev) => {
      if (!ids.some((id) => prev.has(id))) return prev
      const next = new Set(prev)
      for (const id of ids) next.delete(id)
      return next
    })
  }

  function updateSet(exId: string, setId: string, field: "weight" | "reps", value: number | null) {
    const target = exercises.find((e) => e.id === exId)
    const setIndex = target?.sets.findIndex((s) => s.id === setId) ?? -1
    // A weight carries down to the sets after it.
    const propagateWeight = field === "weight" && target != null && setIndex >= 0
    clearGhost(propagateWeight ? target.sets.slice(setIndex).map((s) => s.id) : [setId])
    onUpdate(
      exercises.map((e) => {
        if (e.id !== exId) return e
        const idx = e.sets.findIndex((s) => s.id === setId)
        if (idx < 0) return e
        return {
          ...e,
          sets: e.sets.map((s, i) => {
            if (propagateWeight && i >= idx) return { ...s, weight: value }
            if (s.id === setId) return { ...s, [field]: value }
            return s
          }),
        }
      }),
    )
  }

  function toggleSetComplete(exId: string, setId: string, effort?: SetEffortPatch) {
    const before = exercises.find((e) => e.id === exId)?.sets.find((s) => s.id === setId)
    const wasCompleted = before?.completed ?? false
    setEffortTarget(null)

    const updated = exercises.map((item) => {
      if (item.id !== exId) return item
      return {
        ...item,
        sets: item.sets.map((s) => {
          if (s.id !== setId) return s
          if (s.completed) {
            return { ...s, completed: false, rir: null, rirSkipped: false, techniqueFlag: undefined, painFlag: undefined }
          }
          return { ...s, completed: true, ...effort }
        }),
      }
    })
    if (wasCompleted) {
      setRestEndsAt(null)
      // Re-opening a set re-arms the movement-complete overview.
      setAckedSummaryIds((prev) => {
        if (!prev.has(exId)) return prev
        const next = new Set(prev)
        next.delete(exId)
        return next
      })
      setSummaryEditExId((cur) => (cur === exId ? null : cur))
    } else {
      const after = updated.find((e) => e.id === exId)
      setLastLoggedSetId(setId)
      setRestFlash(false)
      Keyboard.dismiss()
      // A light tick for a set; the whole movement done earns the success buzz.
      buzz(after && isExerciseComplete(after) ? "success" : "light")
      if (restConfig.enabled) {
        setRestTotalSec(restConfig.seconds)
        setRestEndsAt(Date.now() + restConfig.seconds * 1000)
      }
    }
    onUpdate(updated)
  }

  function adjustRest(deltaSec: number) {
    if (restEndsAt == null) return
    const nextEnd = Math.max(Date.now() + 1000, restEndsAt + deltaSec * 1000)
    setRestEndsAt(nextEnd)
    setRestTotalSec((total) => Math.max(1, total + (nextEnd - restEndsAt) / 1000))
  }

  async function confirmEnd() {
    if (ending || confirmEndAction == null) return
    const action = confirmEndAction
    setEnding(true)
    buzz(action === "discard" ? "warning" : "success")
    try {
      if (action === "discard") await onDiscard()
      else await onFinish()
    } finally {
      setEnding(false)
      setConfirmEndAction(null)
    }
  }

  /**
   * Progressive overload coach: write the next planned set's load and rep target. Weight propagates down to
   * later un-logged sets. `auto` marks a recommendation the coach applied on its own: it may overwrite its own
   * earlier suggestion but never a number the user typed.
   */
  function applyRecToNextSet(exId: string, weight: number | null, reps: number | null, auto = false) {
    const target = exercises.find((e) => e.id === exId)
    if (!target) return
    const idx = target.sets.findIndex((s) => !s.completed)
    if (idx < 0) return
    const writable = (s: ExerciseSet) => !auto || !touchedSetIds.has(s.id)
    if (!writable(target.sets[idx])) return
    if (weight == null && reps == null) return

    const affectedIds =
      weight != null
        ? target.sets
            .slice(idx)
            .filter((s) => !s.completed && writable(s))
            .map((s) => s.id)
        : [target.sets[idx].id]
    if (auto) {
      // Coach-written values stay muted until the user edits them.
      setGhostSetIds((prev) => new Set([...prev, ...affectedIds]))
    } else {
      clearGhost(affectedIds)
    }
    const affected = new Set(affectedIds)
    onUpdate(
      exercises.map((e) => {
        if (e.id !== exId) return e
        return {
          ...e,
          sets: e.sets.map((s, i) => {
            if (i === idx) return { ...s, ...(weight != null ? { weight } : {}), ...(reps != null ? { reps } : {}) }
            if (weight != null && i > idx && !s.completed && affected.has(s.id)) return { ...s, weight }
            return s
          }),
        }
      }),
    )
  }

  /** Progressive overload coach: append a clearly-optional extra working set. */
  function addOptionalSet(exId: string, weight: number | null, reps: number | null) {
    onUpdate(
      exercises.map((item) => {
        if (item.id !== exId) return item
        const last = item.sets[item.sets.length - 1]
        return {
          ...item,
          sets: [
            ...item.sets,
            {
              id: uid(),
              setNumber: item.sets.length + 1,
              weight: weight ?? last?.weight ?? null,
              reps: reps ?? last?.reps ?? null,
              type: "working" as const,
              completed: false,
              optionalSet: true,
            },
          ],
        }
      }),
    )
  }

  function cycleSetType(exId: string, setId: string) {
    onUpdate(
      exercises.map((item) => {
        if (item.id !== exId) return item
        return {
          ...item,
          sets: item.sets.map((s) =>
            s.id !== setId ? s : { ...s, type: SET_TYPES[(SET_TYPES.indexOf(s.type) + 1) % SET_TYPES.length] },
          ),
        }
      }),
    )
  }

  /* ── What is on screen ── */

  // Dialogs stay mounted for their closing animation (180ms) once their state clears.
  const picker = useLinger(showPicker ? true : null, DIALOG_LINGER_MS)
  const plateCalc = useLinger(plateCalcTarget, DIALOG_LINGER_MS)
  const machinePick = useLinger(machinePickerExId, DIALOG_LINGER_MS)
  const confirm = useLinger(confirmEndAction, DIALOG_LINGER_MS)

  const loggedVol = completedVolume(exercises)
  const queue = getActiveWorkoutQueue(exercises, skippedExerciseIds)
  const pinnedExercise = pinnedExerciseId != null ? (exercises.find((e) => e.id === pinnedExerciseId) ?? null) : null
  const targetExerciseId = pinnedExercise?.id ?? queue.current?.id ?? null
  const ex = displayedExerciseId != null ? (exercises.find((e) => e.id === displayedExerciseId) ?? null) : null
  const machinePickerExercise =
    machinePick.value != null ? (exercises.find((e) => e.id === machinePick.value) ?? null) : null

  /** Distinct machines a movement has been logged on, newest first. */
  const recentMachinesFor = (name: string): string[] => {
    const wanted = name.trim().toLowerCase()
    const out: string[] = []
    const completed = previousSessions
      .filter((s) => s.status === "completed")
      .sort(
        (a, b) =>
          new Date(b.finishedAt ?? b.startedAt).getTime() - new Date(a.finishedAt ?? a.startedAt).getTime(),
      )
    for (const s of completed) {
      for (const item of normalizeWorkoutSessionExercises<SessionExercise>(s.exercises)) {
        if (item.name.trim().toLowerCase() !== wanted) continue
        if (!item.machineId || out.includes(item.machineId)) continue
        out.push(item.machineId)
      }
    }
    return out
  }

  useEffect(() => {
    if (cardTimer.current != null) {
      clearTimeout(cardTimer.current)
      cardTimer.current = null
    }
    // Hold on a completed movement until its overview is acknowledged: never auto-advance.
    if (displayedExerciseId != null) {
      const displayed = exercisesRef.current.find((e) => e.id === displayedExerciseId) ?? null
      if (displayed != null && isExerciseComplete(displayed) && !ackedSummaryIds.has(displayedExerciseId)) return
    }
    if (targetExerciseId == null) {
      setDisplayedExerciseId(null)
      setCardPhase("idle")
      return
    }
    if (displayedExerciseId == null) {
      setDisplayedExerciseId(targetExerciseId)
      setCardPhase("in")
      cardTimer.current = setTimeout(() => setCardPhase("idle"), 450)
      return
    }
    if (targetExerciseId === displayedExerciseId) return

    const leaving = exercisesRef.current.find((e) => e.id === displayedExerciseId) ?? null
    const leavingComplete = leaving != null && isExerciseComplete(leaving)
    setCardPhase(leavingComplete ? "celebrate" : "out")
    cardTimer.current = setTimeout(
      () => {
        setDisplayedExerciseId(targetExerciseId)
        setCardPhase("in")
        scrollRef.current?.scrollTo({ y: 0, animated: false })
        cardTimer.current = setTimeout(() => setCardPhase("idle"), 450)
      },
      leavingComplete ? 520 : 380,
    )
  }, [targetExerciseId, displayedExerciseId, ackedSummaryIds])

  const targetRir = TRAINING_STYLE_DEFINITIONS[trainingStyle].progressionOverrides?.targetRir ?? 2
  const displayedIndex = ex ? exercises.findIndex((e) => e.id === ex.id) : -1
  const exPrevSets = ex ? prevSetsFor(ex) : undefined
  const exComplete = ex ? isExerciseComplete(ex) : false
  const showMovementSummary = ex != null && exComplete && summaryEditExId !== ex.id && !ackedSummaryIds.has(ex.id)
  const logSet = ex && !showMovementSummary ? (ex.sets.find((s) => !s.completed) ?? null) : null
  const viewingOffQueue = pinnedExercise != null && pinnedExercise.id !== queue.current?.id && queue.current != null
  const isDeferred = ex != null && queue.skippedPending.length > 0 && queue.skippedPending[0]?.id === ex.id
  const upNextLabel = logSet ? `Set ${logSet.setNumber} next` : queue.next ? `${queue.next.name} next` : "Last set done"
  const loggedSets = queue.completedSets
  const swapTarget = swapExerciseId != null ? (exercises.find((e) => e.id === swapExerciseId) ?? null) : null
  const why = useLinger(coachWhyOpen && ex ? ex.id : null, DIALOG_LINGER_MS)

  /** Open the plate calculator for `exercise`, prefilled with the weight in hand. */
  function openPlateCalculator(exercise: SessionExercise) {
    const target = logSet ?? exercise.sets[exercise.sets.length - 1] ?? null
    setPlateCalcTarget({
      exId: exercise.id,
      setId: target?.id ?? null,
      weight: plateCalcPrefillWeight(exercise.sets, target?.id ?? null),
    })
  }

  function continueFromSummary(exId: string) {
    setAckedSummaryIds((prev) => new Set(prev).add(exId))
    setPinnedExerciseId((cur) => (cur === exId ? null : cur))
  }

  function copyPreviousIntoSet(exId: string, setId: string, prevSet: ExerciseSet) {
    clearGhost([setId])
    onUpdate(
      exercises.map((e) =>
        e.id !== exId
          ? e
          : {
              ...e,
              sets: e.sets.map((s) =>
                s.id === setId ? { ...s, weight: prevSet.weight ?? s.weight, reps: prevSet.reps ?? s.reps } : s,
              ),
            },
      ),
    )
  }

  function tapSetCheck(exId: string, set: ExerciseSet) {
    if (set.completed || (set.type !== "working" && set.type !== "failure")) {
      toggleSetComplete(exId, set.id)
      return
    }
    if (set.weight == null && set.reps == null) return
    Keyboard.dismiss()
    buzz("select")
    setEffortFlags({ technique: false, pain: false })
    setEffortTarget({ exId, setId: set.id })
  }

  function logWithEffort(exId: string, setId: string, rir: number | null) {
    toggleSetComplete(
      exId,
      setId,
      rir == null
        ? { rir: null, rirSkipped: true }
        : {
            rir,
            rirSkipped: false,
            techniqueFlag: effortFlags.technique || undefined,
            painFlag: effortFlags.pain || undefined,
          },
    )
  }

  function openAddExercise() {
    setMenuOpen(false)
    setOverviewOpen(false)
    setSwapExerciseId(null)
    setShowPicker(true)
  }

  function openSwap(exId: string) {
    setSwapExerciseId(exId)
    setShowPicker(true)
  }

  function closeExerciseMenu() {
    setExerciseMenuOpen(false)
    setRemoveArmed(false)
  }

  /** The back button: an empty workout has nothing to keep, so it simply goes; otherwise ask first. */
  function requestLeave() {
    if (ending || freeFormBusy) return
    if (exercises.length === 0) {
      buzz("light")
      void onDiscard()
      return
    }
    setLeaveOpen(true)
  }
  const requestLeaveRef = useRef(requestLeave)
  useEffect(() => {
    requestLeaveRef.current = requestLeave
  })
  // Android's back button asks the same way.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      requestLeaveRef.current()
      return true
    })
    return () => subscription.remove()
  }, [])

  function startBlank() {
    markBlankWorkout(session.id)
    setBlank(true)
  }

  const styleDefinition = TRAINING_STYLE_DEFINITIONS[trainingStyle]
  const classic = trainingStyle === "classic"
  const focuses = trainingSplitFocuses(trainingSplit)
  const iconColor = mutedFg(0.6)
  const rowIconColor = mutedFg(0.7)

  return (
    <View ref={rootRef} style={styles.root} onLayout={measureFrame}>
      <View style={styles.glow} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={glowId} cx="20%" cy="0%" rx="75%" ry="90%" fx="20%" fy="0%">
              <Stop offset="0" stopColor="rgb(196, 214, 50)" stopOpacity={0.1} />
              <Stop offset="0.72" stopColor="rgb(196, 214, 50)" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
        </Svg>
      </View>

      <View style={[styles.header, { paddingTop: Math.max(rem(0.9), topInset + rem(0.35)) }]}>
        <View style={styles.headerRow}>
          <Press
            onPress={requestLeave}
            pressedScale={0.95}
            style={styles.backButton}
            accessibilityLabel={exercises.length === 0 ? "Cancel workout" : "Back to the hub"}
            hitSlop={6}
          >
            <ChevronLeft size={sp(5)} color={fg(0.8)} strokeWidth={2} />
          </Press>
          <Press
            onPress={() => exercises.length > 0 && setOverviewOpen(true)}
            pressedScale={1}
            pressedOpacity={0.75}
            style={styles.headerTitle}
            accessibilityLabel="Open exercise overview"
          >
            <View style={styles.liveRow}>
              <StatusDot />
              <T v="hudMicro" c={primary(0.8)}>
                Live
              </T>
              <View style={[styles.styleChip, { backgroundColor: classic ? alpha(colors.amber, 0.08) : primary(0.08) }]}>
                <T numberOfLines={1} style={[styles.styleChipText, { color: classic ? alpha(AMBER_100, 0.7) : primary(0.75) }]}>
                  {styleDefinition.shortLabel}
                </T>
              </View>
            </View>
            <T size={rem(1.3)} w="semibold" numberOfLines={1} accessibilityRole="header" style={styles.sessionName}>
              {session.name?.trim() || "Workout"}
            </T>
          </Press>
          <View style={styles.elapsed}>
            <ElapsedText startedAt={session.startedAt} />
            <T v="hudMicro" c={mutedFg(0.45)} style={styles.elapsedLabel}>
              Elapsed
            </T>
          </View>
          <Press
            onPress={() => setMenuOpen(true)}
            pressedScale={0.95}
            style={styles.optionsButton}
            accessibilityLabel="Workout options"
          >
            <Ellipsis size={sp(5)} color={fg(0.8)} strokeWidth={2} />
          </Press>
        </View>

        {exercises.length > 0 ? (
          <Press
            onPress={() => setOverviewOpen(true)}
            pressedScale={1}
            pressedOpacity={0.75}
            style={styles.progress}
            accessibilityLabel={`${queue.completedSets} of ${queue.totalSets} sets complete. Open exercise overview`}
          >
            <LayoutAnimationConfig skipEntering>
              <View style={styles.segments}>
                {exercises.map((item) => {
                  const done = item.sets.filter((s) => s.completed).length
                  return (
                    <Segment
                      key={item.id}
                      fraction={item.sets.length > 0 ? done / item.sets.length : 0}
                      shown={item.id === ex?.id}
                    />
                  )
                })}
              </View>
            </LayoutAnimationConfig>
            <View style={styles.progressCaption}>
              <T size={px(11)} tabular c={mutedFg(0.6)}>
                {queue.completedSets}/{queue.totalSets} sets · {queue.completedMovements}/{queue.movementTotal} done
              </T>
              <View style={styles.progressVolume}>
                <T size={px(11)} tabular c={mutedFg(0.6)}>
                  {formatVolumeLb(loggedVol)} lb
                </T>
                <ChevronRight size={sp(3.5)} color={mutedFg(0.36)} strokeWidth={2} />
              </View>
            </View>
          </Press>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomInset + rem(2) + (Platform.OS === "ios" ? 0 : keyboardCover) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        scrollEventThrottle={32}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y
        }}
      >
        {actionError ? (
          <T size={px(12)} c={RED_400} accessibilityRole="alert" style={styles.actionError}>
            {actionError}
          </T>
        ) : null}

        {exercises.length === 0 ? (
          blank ? (
            <BlankStart
              onAdd={openAddExercise}
              onChoose={() => {
                setBlank(false)
              }}
            />
          ) : (
            <StartChooser
              routines={routines}
              focuses={focuses}
              busyFocus={freeFormBusy ? freeFormSplit : null}
              error={freeFormError}
              onPickRoutine={(routine) => {
                buzz("medium")
                setFreeFormSplit(null)
                onPickRoutine(routine)
              }}
              onPickFocus={(focus) => void generateFreeFormWorkout(focus)}
              onBlank={startBlank}
            />
          )
        ) : ex ? (
          <CardMotion key={ex.id} phase={cardPhase}>
            {/* Inside the card, as on the web, so the tick fades out with the movement it celebrates. */}
            {cardPhase === "celebrate" ? (
              <View style={styles.celebrate} pointerEvents="none">
                <Pop>
                  <View style={styles.celebrateBadge}>
                    <Check size={sp(10)} color={colors.primary} strokeWidth={2} />
                  </View>
                </Pop>
              </View>
            ) : null}

            {viewingOffQueue ? (
              <Rise style={styles.offQueue}>
                <T size={px(12)} c={mutedFg(0.65)}>
                  Viewing out of order
                </T>
                <Press onPress={() => setPinnedExerciseId(null)} style={styles.offQueueBack}>
                  <T size={px(12)} w="semibold" c={colors.primary} numberOfLines={1} style={styles.shrink}>
                    Back to {queue.current?.name ?? "current"}
                  </T>
                  <ChevronRight size={sp(3.5)} color={colors.primary} strokeWidth={2} />
                </Press>
              </Rise>
            ) : null}

            <View style={styles.cardHead}>
              <View style={styles.cardTitle}>
                <T v="hudMicro" c={mutedFg(0.55)}>
                  Exercise {displayedIndex + 1} of {exercises.length}
                  {isDeferred ? <T v="hudMicro" c={alpha(AMBER_400, 0.9)}>{" · back from skip"}</T> : null}
                </T>
                <T size={rem(1.7)} w="semibold" accessibilityRole="header" style={styles.exerciseName}>
                  {ex.name}
                </T>
                <View style={styles.chips}>
                  {ex.primaryMuscles?.slice(0, 3).map((m) => (
                    <View key={m.code} style={styles.muscleChip}>
                      <T size={px(11)} w="medium" c={mutedFg(0.75)}>
                        {m.name}
                      </T>
                    </View>
                  ))}
                  {supportsMachineSelection(ex) ? (
                    <Press
                      onPress={() => setMachinePickerExId(ex.id)}
                      pressedScale={0.98}
                      style={[styles.machineChip, ex.machineId ? styles.machineChipSet : styles.machineChipEmpty]}
                      accessibilityLabel={
                        ex.machineId
                          ? `Change machine — currently ${machineLabel(ex.machineId, ex.machineName) ?? "selected"}`
                          : `Choose a machine for ${ex.name}`
                      }
                    >
                      {ex.machineId ? (
                        <>
                          <MachineBrandMark machineId={ex.machineId} machineName={ex.machineName} size="xs" />
                          <T size={px(11)} w="semibold" c={fg(0.85)} numberOfLines={1} style={styles.shrink}>
                            {machineLabel(ex.machineId, ex.machineName)}
                          </T>
                        </>
                      ) : (
                        <>
                          <Plus size={sp(3)} color={mutedFg(0.6)} strokeWidth={2} />
                          <T size={px(11)} w="semibold" c={mutedFg(0.6)}>
                            Machine
                          </T>
                        </>
                      )}
                    </Press>
                  ) : null}
                </View>
              </View>
              <View style={styles.cardActions}>
                {queue.canSkip && ex.id === queue.current?.id ? (
                  <Press
                    onPress={() => skipExercise(ex.id)}
                    pressedScale={0.95}
                    style={styles.iconButton}
                    accessibilityLabel={`Skip ${ex.name} for now`}
                  >
                    <SkipForward size={rem(1.15)} color={iconColor} strokeWidth={2} />
                  </Press>
                ) : null}
                <Press
                  onPress={() => openSwap(ex.id)}
                  pressedScale={0.95}
                  style={styles.iconButton}
                  accessibilityLabel={`Swap ${ex.name} for another exercise`}
                >
                  <ArrowLeftRight size={rem(1.15)} color={iconColor} strokeWidth={2} />
                </Press>
                <Press
                  onPress={() => openPlateCalculator(ex)}
                  pressedScale={0.95}
                  style={styles.iconButton}
                  accessibilityLabel="Plate calculator"
                >
                  <BarbellIcon size={rem(1.15)} color={iconColor} />
                </Press>
                <Press
                  onPress={() => setExerciseMenuOpen(true)}
                  pressedScale={0.95}
                  style={styles.iconButton}
                  accessibilityLabel={`More options for ${ex.name}`}
                >
                  <Ellipsis size={sp(5)} color={iconColor} strokeWidth={2} />
                </Press>
              </View>
            </View>

            <Swap swapKey={showMovementSummary}>
              {showMovementSummary ? (
                <View style={styles.summary}>
                  <MovementComplete
                    exercise={ex}
                    sessions={previousSessions}
                    sessionId={session.id}
                    trainingStyle={trainingStyle}
                    isLastMovement={queue.remaining.length === 0}
                    onContinue={() => continueFromSummary(ex.id)}
                    onEditSets={() => setSummaryEditExId(ex.id)}
                    onAddOptionalSet={(weight, reps) => addOptionalSet(ex.id, weight, reps)}
                  />
                </View>
              ) : (
                <>
                  <View style={styles.table}>
                    <SetTable
                      exercise={ex}
                      prevSets={exPrevSets}
                      logSetId={logSet?.id ?? null}
                      lastLoggedSetId={lastLoggedSetId}
                      ghostSetIds={ghostSetIds}
                      effortSetId={effortTarget?.exId === ex.id ? effortTarget.setId : null}
                      effortFlags={effortFlags}
                      targetRir={targetRir}
                      restFlash={restFlash}
                      onCycleType={(setId) => cycleSetType(ex.id, setId)}
                      onCopyPrevious={(setId, prev) => copyPreviousIntoSet(ex.id, setId, prev)}
                      onChange={(setId, field, value) => updateSet(ex.id, setId, field, value)}
                      onTouch={(setId) => clearGhost([setId])}
                      onCheck={(set) => tapSetCheck(ex.id, set)}
                      onRemove={(setId) => removeSet(ex.id, setId)}
                      onToggleFlag={(flag) => setEffortFlags((flags) => ({ ...flags, [flag]: !flags[flag] }))}
                      onCancelEffort={() => setEffortTarget(null)}
                      onLogEffort={(setId, rir) => logWithEffort(ex.id, setId, rir)}
                      onFieldFocus={(input) => {
                        focusedInput.current = input
                        if (keyboardHeight > 0) setTimeout(revealField, 80)
                      }}
                    />
                  </View>

                  {/* Glides down or up as sets are added and removed above it. */}
                  <Animated.View layout={layout.smooth}>
                    <Press onPress={() => addSet(ex.id)} pressedScale={0.99} style={styles.addSet}>
                      <Plus size={sp(4)} color={mutedFg(0.65)} strokeWidth={2} />
                      <T size={ui(13)} w="semibold" c={mutedFg(0.65)}>
                        Add set
                      </T>
                    </Press>
                    {ex.sets.length > 1 ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(11)} c={mutedFg(0.35)} style={styles.hint}>
                          Swipe a set left to remove it · tap the set number to change its type
                        </T>
                      </Animated.View>
                    ) : null}

                    <Swap swapKey={exComplete && summaryEditExId === ex.id}>
                      {exComplete && summaryEditExId === ex.id ? (
                        <Press onPress={() => setSummaryEditExId(null)} pressedScale={0.99} style={styles.doneEditing}>
                          <Check size={sp(4)} color={colors.primary} strokeWidth={2} />
                          <T size={ui(13)} w="semibold" c={colors.primary}>
                            Done editing — view summary
                          </T>
                        </Press>
                      ) : (
                        <Coach
                          key={ex.id}
                          exercise={ex}
                          setCount={ex.sets.length}
                          sessions={previousSessions}
                          sessionId={session.id}
                          trainingStyle={trainingStyle}
                          onApplyToNextSet={(weight, reps, auto) => applyRecToNextSet(ex.id, weight, reps, auto)}
                          onAddOptionalSet={(weight, reps) => addOptionalSet(ex.id, weight, reps)}
                          onOpenWhy={() => setCoachWhyOpen(true)}
                        />
                      )}
                    </Swap>

                    {queue.next && queue.next.id !== ex.id && !queue.allSetsComplete ? (
                      <Press
                        onPress={() => setOverviewOpen(true)}
                        pressedScale={1}
                        pressedOpacity={0.75}
                        style={styles.upNext}
                      >
                        <View style={styles.upNextText}>
                          <T v="hudMicro" c={mutedFg(0.45)}>
                            Up next
                          </T>
                          <T size={ui(14)} w="medium" c={fg(0.8)} numberOfLines={1} style={styles.upNextName}>
                            {queue.next.name}
                          </T>
                        </View>
                        <ChevronRight size={sp(4)} color={mutedFg(0.4)} strokeWidth={2} />
                      </Press>
                    ) : null}
                  </Animated.View>
                </>
              )}
            </Swap>
          </CardMotion>
        ) : queue.allSetsComplete ? (
          <View style={styles.allDone}>
            <Pop>
              <View style={styles.allDoneBadge}>
                <Check size={sp(9)} color={colors.primary} strokeWidth={2} />
              </View>
            </Pop>
            <T v="2xl" w="semibold" style={styles.allDoneTitle}>
              Every set logged
            </T>
            <ElapsedLine
              startedAt={session.startedAt}
              text={(timer) => `${loggedSets} sets · ${formatVolumeLb(loggedVol)} lb in ${timer}`}
            />
            <Cta onPress={() => setConfirmEndAction("finish")} style={styles.finishCta}>
              <Flag size={sp(4)} color={colors.primary} strokeWidth={2} />
              <T size={ui(15)} w="semibold" c={colors.primary}>
                Finish workout
              </T>
            </Cta>
            <Press onPress={openAddExercise} style={styles.quietAction}>
              <Plus size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
              <T size={ui(13)} w="medium" c={mutedFg(0.7)}>
                Add another exercise
              </T>
            </Press>
          </View>
        ) : null}
      </ScrollView>

      <RestDock
        restEndsAt={restEndsAt}
        restTotalSec={restTotalSec}
        flash={restFlash}
        upNextLabel={upNextLabel}
        bottomInset={bottomInset}
        onAdjust={adjustRest}
        onSkip={() => {
          setRestEndsAt(null)
          setRestFlash(false)
        }}
      />

      <AwSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Workout">
        <SheetRow
          icon={<Plus size={sp(5)} color={colors.primary} strokeWidth={2} />}
          label="Add exercise"
          onPress={openAddExercise}
        />
        {exercises.length > 0 ? (
          <SheetRow
            icon={<ListOrdered size={sp(5)} color={rowIconColor} strokeWidth={2} />}
            label="Exercises"
            value={`${queue.completedMovements}/${queue.movementTotal}`}
            onPress={() => {
              setMenuOpen(false)
              setOverviewOpen(true)
            }}
          />
        ) : null}
        <SheetRow
          icon={<Timer size={sp(5)} color={rowIconColor} strokeWidth={2} />}
          label="Rest timer"
          value={restConfig.enabled ? formatRestCountdown(restConfig.seconds) : "Off"}
          last
          onPress={() => {
            setMenuOpen(false)
            setRestSheetOpen(true)
          }}
        />
        <View style={styles.menuActions}>
          <Cta
            onPress={() => {
              setMenuOpen(false)
              setConfirmEndAction("finish")
            }}
            style={styles.menuFinish}
          >
            <Flag size={sp(4)} color={colors.primary} strokeWidth={2} />
            <T size={ui(15)} w="semibold" c={colors.primary}>
              Finish workout
            </T>
          </Cta>
          <Press
            onPress={() => {
              setMenuOpen(false)
              setConfirmEndAction("discard")
            }}
            style={styles.menuDiscard}
          >
            <Trash2 size={sp(4)} color={alpha(RED_400, 0.9)} strokeWidth={2} />
            <T size={ui(14)} w="semibold" c={alpha(RED_400, 0.9)}>
              Discard workout
            </T>
          </Press>
        </View>
      </AwSheet>

      <AwSheet
        open={overviewOpen}
        onClose={() => setOverviewOpen(false)}
        title="Exercises"
        description={`${queue.completedSets} of ${queue.totalSets} sets logged · ${formatVolumeLb(loggedVol)} lb`}
      >
        {exercises.map((item, index) => {
          const done = item.sets.filter((s) => s.completed).length
          const complete = isExerciseComplete(item)
          const shown = item.id === ex?.id
          const skipped = skippedExerciseIds.includes(item.id) && !complete
          return (
            <Press
              key={item.id}
              onPress={() => jumpToExercise(item.id)}
              pressedScale={1}
              pressedOpacity={0.7}
              style={[styles.overviewRow, index === exercises.length - 1 ? styles.noBorder : null]}
            >
              <View
                style={[
                  styles.overviewIndex,
                  complete
                    ? { backgroundColor: primary(0.15), borderColor: primary(0.4) }
                    : shown
                      ? { borderColor: primary(0.7), borderWidth: 2 }
                      : { borderColor: white(0.14) },
                ]}
              >
                {complete ? (
                  <Check size={sp(4)} color={colors.primary} strokeWidth={3} />
                ) : (
                  <T size={ui(13)} w="bold" tabular c={shown ? colors.primary : mutedFg(0.7)}>
                    {index + 1}
                  </T>
                )}
              </View>
              <View style={styles.overviewText}>
                <T size={ui(15)} w="medium" numberOfLines={1}>
                  {item.name}
                </T>
                <T size={px(12)} tabular c={mutedFg(0.55)} style={styles.overviewMeta}>
                  {done}/{item.sets.length} sets
                  {shown ? <T size={px(12)} c={primary(0.85)}>{" · on screen"}</T> : null}
                  {skipped ? <T size={px(12)} c={alpha(AMBER_400, 0.85)}>{" · skipped"}</T> : null}
                </T>
              </View>
              <ChevronRight size={sp(4)} color={mutedFg(0.35)} strokeWidth={2} />
            </Press>
          )
        })}
        <Press onPress={openAddExercise} style={[styles.addSet, styles.overviewAdd]}>
          <Plus size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
          <T size={ui(13)} w="semibold" c={mutedFg(0.7)}>
            Add exercise
          </T>
        </Press>
        {exercises.length > 0 ? (
          <MuscleLoadWidget
            style={styles.loadWidget}
            exercises={exercises}
            currentPrimaryMuscles={ex?.primaryMuscles}
            currentSecondaryMuscles={ex?.secondaryMuscles}
          />
        ) : null}
      </AwSheet>

      <AwSheet
        open={restSheetOpen}
        onClose={() => setRestSheetOpen(false)}
        title="Rest timer"
        description="Starts automatically each time you log a set."
      >
        <Press
          onPress={() => {
            const next = saveWorkoutRestConfig({ enabled: !restConfig.enabled })
            setRestConfig(next)
            if (!next.enabled) setRestEndsAt(null)
          }}
          pressedScale={1}
          style={styles.switchRow}
          accessibilityRole="switch"
          accessibilityState={{ checked: restConfig.enabled }}
        >
          <T size={ui(15)} w="medium">
            Auto-start rest
          </T>
          <SwitchTrack checked={restConfig.enabled} />
        </Press>
        <RestPresets enabled={restConfig.enabled}>
          {REST_PRESETS.map(({ sec, label }) => {
            const selected = restConfig.seconds === sec
            return (
              <Press
                key={sec}
                onPress={() => setRestConfig(saveWorkoutRestConfig({ seconds: sec }))}
                pressedScale={0.97}
                style={styles.preset}
                accessibilityState={{ selected }}
              >
                <TintLayer on={selected} off={PRESET_PLAIN} onTint={PRESET_SELECTED} radius={radius["2xl"]} />
                <T size={ui(14)} w="semibold" tabular c={selected ? colors.primary : fg(0.8)}>
                  {label}
                </T>
              </Press>
            )
          })}
        </RestPresets>
      </AwSheet>

      <AwSheet open={exerciseMenuOpen && ex != null} onClose={closeExerciseMenu} title={ex?.name ?? "Exercise"}>
        {ex ? (
          <View>
            <SheetRow
              icon={<Calculator size={sp(5)} color={rowIconColor} strokeWidth={2} />}
              label="Plate calculator"
              value={logSet ? `Set ${logSet.setNumber}` : null}
              onPress={() => {
                closeExerciseMenu()
                openPlateCalculator(ex)
              }}
            />
            <SheetRow
              icon={<Plus size={sp(5)} color={rowIconColor} strokeWidth={2} />}
              label="Add set"
              onPress={() => {
                closeExerciseMenu()
                addSet(ex.id)
              }}
            />
            <SheetRow
              icon={<ArrowLeftRight size={sp(5)} color={rowIconColor} strokeWidth={2} />}
              label="Swap exercise"
              onPress={() => {
                closeExerciseMenu()
                openSwap(ex.id)
              }}
            />
            {supportsMachineSelection(ex) ? (
              <SheetRow
                icon={<Dumbbell size={sp(5)} color={rowIconColor} strokeWidth={2} />}
                label="Machine"
                value={machineLabel(ex.machineId, ex.machineName) ?? "None"}
                onPress={() => {
                  closeExerciseMenu()
                  setMachinePickerExId(ex.id)
                }}
              />
            ) : null}
            <SheetRow
              icon={<Trash2 size={sp(5)} color={removeArmed ? RED_300 : RED_400} strokeWidth={2} />}
              label={removeArmed ? "Tap again to remove" : "Remove exercise"}
              value={
                removeArmed && ex.sets.some((s) => s.completed)
                  ? `${ex.sets.filter((s) => s.completed).length} logged sets`
                  : null
              }
              color={removeArmed ? RED_300 : RED_400}
              last
              onPress={() => {
                if (!removeArmed) {
                  setRemoveArmed(true)
                  return
                }
                closeExerciseMenu()
                removeExercise(ex.id)
              }}
            />
          </View>
        ) : null}
      </AwSheet>

      <AwDialog open={leaveOpen} onClose={() => setLeaveOpen(false)} maxWidth={rem(24)} label="Back to the hub?">
        <View style={styles.confirmText}>
          <T v="lg" w="semibold" accessibilityRole="header">
            Back to the hub?
          </T>
          <T v="sm" c={colors.mutedForeground}>
            Your workout stays live. Jump back in from the top of the hub.
          </T>
        </View>
        <View style={styles.confirmButtons}>
          <DialogButton variant="outline" onPress={() => setLeaveOpen(false)}>
            <T size={ui(15)} w="medium">
              Stay
            </T>
          </DialogButton>
          <DialogButton
            variant="glass"
            onPress={() => {
              setLeaveOpen(false)
              buzz("light")
              onLeave()
            }}
          >
            <House size={sp(4)} color={colors.primary} strokeWidth={2} />
            <T size={ui(15)} w="semibold" c={colors.primary}>
              Go to hub
            </T>
          </DialogButton>
        </View>
      </AwDialog>

      <AwDialog
        open={confirmEndAction !== null}
        onClose={() => setConfirmEndAction(null)}
        dismissable={!ending}
        maxWidth={rem(24)}
        label={confirm.value === "discard" ? "Discard this workout?" : "Finish workout?"}
      >
        {confirm.value ? (
          <ConfirmEnd
            action={confirm.value}
            ending={ending}
            startedAt={session.startedAt}
            loggedSets={loggedSets}
            openSets={queue.totalSets - queue.completedSets}
            volume={formatVolumeLb(loggedVol)}
            onCancel={() => setConfirmEndAction(null)}
            onConfirm={() => void confirmEnd()}
          />
        ) : null}
      </AwDialog>

      {why.value && ex ? (
        <CoachWhy
          open={why.open}
          exercise={ex}
          sessions={previousSessions}
          sessionId={session.id}
          trainingStyle={trainingStyle}
          onClose={() => setCoachWhyOpen(false)}
          onPrefsChange={() => setPrefsRev((rev) => rev + 1)}
        />
      ) : null}

      {plateCalc.value ? (
        <PlateCalculator
          open={plateCalc.open}
          initialWeight={plateCalc.value.weight}
          onClose={() => setPlateCalcTarget(null)}
          onApply={(weightLb) => {
            if (plateCalcTarget?.setId) updateSet(plateCalcTarget.exId, plateCalcTarget.setId, "weight", weightLb)
            setPlateCalcTarget(null)
          }}
        />
      ) : null}

      {machinePickerExercise ? (
        <MachinePicker
          open={machinePick.open}
          exerciseName={machinePickerExercise.name}
          value={{
            machineId: machinePickerExercise.machineId ?? null,
            machineName: machinePickerExercise.machineName ?? null,
          }}
          recentMachineIds={recentMachinesFor(machinePickerExercise.name)}
          onSelect={(selection) => setExerciseMachine(machinePickerExercise.id, selection)}
          onClose={() => setMachinePickerExId(null)}
        />
      ) : null}

      {picker.value ? (
        <ExercisePicker
          open={picker.open}
          title={swapTarget ? "Swap exercise" : "Add Exercise"}
          focusMuscle={swapTarget?.primaryMuscles?.[0]?.name ?? null}
          focusGroups={freeFormSplit ? pickerGroupsForFocus(freeFormSplit) : inferPickerGroupsFromText(session.name)}
          currentNames={exercises.map((item) => item.name)}
          recentNames={
            swapTarget
              ? getRecentSubstitutes({
                  fromName: swapTarget.originalName || swapTarget.name,
                  templateId,
                  templateExerciseId: swapTarget.templateExerciseId,
                }).filter((name) => name.toLowerCase() !== swapTarget.name.toLowerCase())
              : []
          }
          frequencySessions={previousSessions}
          onClose={() => {
            setShowPicker(false)
            setSwapExerciseId(null)
          }}
          onSelect={(picked) => {
            if (swapTarget) swapExercise(swapTarget.id, picked)
            else addExercise(picked)
            setShowPicker(false)
            setSwapExerciseId(null)
          }}
        />
      ) : null}
    </View>
  )
}

/** The session clock in the header. It ticks on its own, so the workout does not re-render every second. */
function ElapsedText({ startedAt }: { startedAt: string }) {
  const elapsed = useElapsedSeconds(startedAt)
  return (
    <T size={rem(1.75)} w="bold" tabular c={colors.primary} style={styles.elapsedTime}>
      {formatTimer(elapsed)}
    </T>
  )
}

function ElapsedLine({ startedAt, text }: { startedAt: string; text: (timer: string) => string }) {
  const elapsed = useElapsedSeconds(startedAt)
  return (
    <T v="sm" c={mutedFg(0.65)} style={styles.allDoneLine}>
      {text(formatTimer(elapsed))}
    </T>
  )
}

/**
 * One movement's share of the progress rail: it fills over 500ms `ease-out`, and the movement on screen lifts
 * (`scale-y-[1.35]`) and brightens over 300ms. Movements added or removed make room smoothly (phone-only).
 */
function Segment({ fraction, shown }: { fraction: number; shown: boolean }) {
  const width = useSharedValue(fraction)
  useEffect(() => {
    width.value = withTiming(fraction, { duration: 500, easing: cssEaseOut, reduceMotion: ReduceMotion.System })
  }, [fraction, width])
  const focus = useToggle(shown, 300)
  const fill = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }))
  const track = useAnimatedStyle(() => ({
    height: SEGMENT_HEIGHT * (1 + 0.35 * focus.value),
    backgroundColor: interpolateColor(focus.value, [0, 1], [SEGMENT_IDLE, SEGMENT_SHOWN]),
  }))
  return (
    <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth} style={styles.segmentSlot}>
      <Animated.View style={[styles.segment, track]}>
        <Animated.View style={[styles.segmentFill, fill]} />
      </Animated.View>
    </Animated.View>
  )
}

/** The rest presets, dimmed while auto-start is off (`transition-opacity`). */
function RestPresets({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const on = useToggle(enabled)
  const dim = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * on.value }))
  return (
    <Animated.View style={[styles.presets, dim]} pointerEvents={enabled ? "auto" : "none"}>
      {children}
    </Animated.View>
  )
}

/** The web's `workout-card-exit` / `-enter`: a movement leaves to the left and the next arrives from the right. */
function CardMotion({ phase, children }: { phase: CardPhase; children: ReactNode }) {
  const settle = useSharedValue(phase === "in" ? 0 : 1)
  const side = useSharedValue(1)
  useEffect(() => {
    if (phase === "in") {
      side.value = 1
      settle.value = 0
      settle.value = withTiming(1, { duration: 450, easing: Easing.bezier(0.16, 1, 0.3, 1), reduceMotion: ReduceMotion.System })
    } else if (phase === "out" || phase === "celebrate") {
      side.value = -1
      settle.value = withTiming(0, { duration: 380, easing: Easing.bezier(0.4, 0, 0.2, 1), reduceMotion: ReduceMotion.System })
    } else {
      settle.value = 1
    }
  }, [phase, settle, side])
  const card = useAnimatedStyle(() => ({
    opacity: settle.value,
    transform: [{ translateX: side.value * (1 - settle.value) * 36 }, { scale: 0.96 + settle.value * 0.04 }],
  }))
  return <Animated.View style={card}>{children}</Animated.View>
}

/** The web's `workout-complete-pop`. */
function Pop({ children }: { children: ReactNode }) {
  const scale = useSharedValue(0.5)
  const opacity = useSharedValue(0)
  useEffect(() => {
    const easing = Easing.bezier(0.16, 1, 0.3, 1)
    opacity.value = withTiming(1, { duration: 275, easing, reduceMotion: ReduceMotion.System })
    scale.value = withSequence(
      ReduceMotion.System,
      withTiming(1.12, { duration: 275, easing }),
      withTiming(1, { duration: 225, easing }),
    )
  }, [scale, opacity])
  const pop = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }))
  return <Animated.View style={pop}>{children}</Animated.View>
}

function ConfirmEnd({
  action,
  ending,
  startedAt,
  loggedSets,
  openSets,
  volume,
  onCancel,
  onConfirm,
}: {
  action: "discard" | "finish"
  ending: boolean
  startedAt: string
  loggedSets: number
  openSets: number
  volume: string
  onCancel: () => void
  onConfirm: () => void
}) {
  const timer = formatTimer(useElapsedSeconds(startedAt))
  const discard = action === "discard"
  const description = discard
    ? loggedSets > 0
      ? `You'll lose ${loggedSets} logged ${loggedSets === 1 ? "set" : "sets"} and ${timer} of training. This can't be undone.`
      : "This session will be removed. This can't be undone."
    : openSets > 0
      ? `${openSets} planned ${openSets === 1 ? "set is" : "sets are"} still open — they won't count. Save ${loggedSets} logged ${loggedSets === 1 ? "set" : "sets"}?`
      : `Save ${loggedSets} sets · ${volume} lb in ${timer}.`
  return (
    <View>
      <View style={styles.confirmText}>
        <T v="lg" w="semibold" accessibilityRole="header">
          {discard ? "Discard this workout?" : "Finish workout?"}
        </T>
        <T v="sm" c={colors.mutedForeground}>
          {description}
        </T>
      </View>
      <View style={styles.confirmButtons}>
        <DialogButton variant="outline" disabled={ending} onPress={onCancel}>
          <T size={ui(15)} w="medium">
            {discard ? "Keep training" : "Not yet"}
          </T>
        </DialogButton>
        <DialogButton variant={discard ? "destructive" : "glass"} disabled={ending} onPress={onConfirm}>
          {ending ? (
            <Spinner size={sp(4)} color={discard ? colors.destructive : colors.primary} />
          ) : discard ? null : (
            <Flag size={sp(4)} color={colors.primary} strokeWidth={2} />
          )}
          <T size={ui(15)} w="semibold" c={discard ? colors.destructive : colors.primary}>
            {discard ? "Discard" : "Finish"}
          </T>
        </DialogButton>
      </View>
    </View>
  )
}

const SEGMENT_HEIGHT = sp(1.5)
const SEGMENT_IDLE = white(0.08)
const SEGMENT_SHOWN = white(0.14)
const PRESET_PLAIN: Tint = { background: primary(0), border: white(0.09) }
const PRESET_SELECTED: Tint = { background: primary(0.1), border: primary(0.25) }

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SURFACE, overflow: "hidden" },
  glow: { position: "absolute", left: 0, right: 0, top: 0, height: sp(56) },
  header: { paddingHorizontal: sp(5), paddingBottom: sp(3) },
  headerRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  headerTitle: { flex: 1, minWidth: 0 },
  liveRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  styleChip: { flexShrink: 1, borderRadius: radius.full, paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  styleChipText: {
    fontSize: px(9),
    lineHeight: px(9) * 1.5,
    fontFamily: "Geist_600SemiBold",
    letterSpacing: px(9) * 0.12,
    textTransform: "uppercase",
  },
  sessionName: { marginTop: sp(1), lineHeight: rem(1.3) * 1.25, letterSpacing: rem(1.3) * -0.025 },
  elapsed: { alignItems: "flex-end" },
  elapsedTime: { lineHeight: rem(1.75) * 1.02 },
  elapsedLabel: { marginTop: sp(1) },
  backButton: {
    width: sp(10),
    height: sp(10),
    marginLeft: -sp(1.5),
    marginRight: -sp(1),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  optionsButton: {
    width: sp(11),
    height: sp(11),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.09),
    backgroundColor: white(0.03),
    alignItems: "center",
    justifyContent: "center",
  },
  progress: { marginTop: sp(4) },
  segments: { flexDirection: "row", gap: sp(1), height: sp(1.5) * 1.35, alignItems: "center" },
  segmentSlot: { flex: 1 },
  segment: { height: SEGMENT_HEIGHT, borderRadius: radius.full, backgroundColor: SEGMENT_IDLE, overflow: "hidden" },
  segmentFill: { height: "100%", borderRadius: radius.full, backgroundColor: colors.primary },
  progressCaption: { marginTop: sp(2) - (sp(1.5) * 0.35) / 2, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressVolume: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  scroll: { flex: 1, borderTopWidth: 1, borderTopColor: white(0.05) },
  content: { flexGrow: 1, paddingHorizontal: sp(5), paddingTop: sp(5) },
  actionError: { marginBottom: sp(4), textAlign: "center" },
  quietAction: {
    alignSelf: "center",
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(4),
  },
  offQueue: {
    marginBottom: sp(4),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
    paddingBottom: sp(3),
  },
  offQueueBack: { minHeight: sp(9), flexShrink: 1, flexDirection: "row", alignItems: "center", gap: sp(1) },
  shrink: { flexShrink: 1 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", gap: sp(2) },
  cardTitle: { flex: 1, minWidth: 0 },
  exerciseName: { marginTop: sp(1.5), lineHeight: rem(1.7) * 1.08, letterSpacing: rem(1.7) * -0.025 },
  chips: { marginTop: sp(2.5), flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(1.5) },
  muscleChip: { borderRadius: radius.full, backgroundColor: white(0.05), paddingHorizontal: sp(2.5), paddingVertical: sp(1) },
  machineChip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    paddingVertical: sp(1),
    paddingRight: sp(2.5),
  },
  machineChipSet: { backgroundColor: white(0.07), paddingLeft: sp(1) },
  machineChipEmpty: { borderWidth: 1, borderStyle: "dashed", borderColor: white(0.15), paddingLeft: sp(2) },
  cardActions: { flexDirection: "row", alignItems: "center", marginRight: -sp(2) },
  iconButton: { width: sp(11), height: sp(11), borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  summary: { marginTop: sp(4) },
  table: { marginTop: sp(5) },
  addSet: {
    marginTop: sp(2),
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
  },
  hint: { marginTop: sp(2), textAlign: "center" },
  doneEditing: {
    marginTop: sp(5),
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: primary(0.25),
  },
  upNext: {
    marginTop: sp(6),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.06),
    paddingTop: sp(4),
  },
  upNextText: { flex: 1, minWidth: 0 },
  upNextName: { marginTop: sp(0.5) },
  allDone: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: sp(10) },
  allDoneBadge: {
    width: sp(20),
    height: sp(20),
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: primary(0.3),
    backgroundColor: primary(0.15),
    alignItems: "center",
    justifyContent: "center",
  },
  allDoneTitle: { marginTop: sp(5) },
  allDoneLine: { marginTop: sp(1.5), textAlign: "center" },
  finishCta: { marginTop: sp(7), height: sp(14), width: "100%", maxWidth: rem(18) },
  celebrate: { position: "absolute", left: 0, right: 0, top: sp(24), alignItems: "center", zIndex: 20 },
  celebrateBadge: {
    width: sp(20),
    height: sp(20),
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: primary(0.4),
    backgroundColor: primary(0.2),
    alignItems: "center",
    justifyContent: "center",
    boxShadow: `0 0 40px ${lime(0.25)}`,
  },
  menuActions: { marginTop: sp(5), gap: sp(2.5), paddingBottom: sp(1) },
  menuFinish: { height: sp(14) },
  menuDiscard: {
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
  },
  overviewRow: {
    minHeight: sp(16),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3.5),
    paddingVertical: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  noBorder: { borderBottomWidth: 0 },
  overviewIndex: {
    width: sp(9),
    height: sp(9),
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  overviewText: { flex: 1, minWidth: 0 },
  overviewMeta: { marginTop: sp(0.5) },
  overviewAdd: { marginTop: sp(2) },
  loadWidget: { marginTop: sp(5) },
  switchRow: {
    minHeight: sp(14),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingVertical: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  presets: { marginTop: sp(4), flexDirection: "row", flexWrap: "wrap", gap: sp(2), paddingBottom: sp(1) },
  preset: {
    flexBasis: "30%",
    flexGrow: 1,
    height: sp(12),
    borderRadius: radius["2xl"],
    alignItems: "center",
    justifyContent: "center",
  },
  confirmText: { gap: sp(2), paddingHorizontal: sp(5), paddingTop: sp(5), paddingBottom: sp(3) },
  confirmButtons: { flexDirection: "row", gap: sp(2.5), paddingHorizontal: sp(5), paddingBottom: sp(5), paddingTop: sp(2) },
})
