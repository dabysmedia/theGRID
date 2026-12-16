/** Full-screen plan setup. The optional profile photo and first-week planner
 * surround the shared plan steps. Keep the outgoing pane for its exit only. */
import MaskedViewClass from "@react-native-masked-view/masked-view"
import { LinearGradient as Fade } from "expo-linear-gradient"
import { useContext, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactElement } from "react"
import { BackHandler, Keyboard, Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent, type ViewProps } from "react-native"
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import type { OnboardingPrefill } from "@/lib/onboarding/types"
import {
  WIZARD_STEPS,
  buildSubmission,
  derivePlan,
  firstIncompleteStep,
  initialDraft,
  isStepComplete,
  restoreDraft,
  type WizardDraft,
  type WizardStep,
} from "@/lib/onboarding/wizard"
import { normalizePlanMode, type PlanMode, type WeekPlanResponse } from "@/lib/week-plan"

import { apiSend, useApi, useLogSaved } from "~/data/query"
import { PROGRESS_STEPS, paneArea, type PaneKey } from "~/features/onboarding/areas"
import { Action, WIZARD_GUTTER, WizardHeader, WizardProgress } from "~/features/onboarding/chrome"
import {
  AreaProvider,
  WizardProvider,
  type SaveState,
  type WizardContextValue,
  type WizardMode,
} from "~/features/onboarding/parts"
import { PhotoStep } from "~/features/onboarding/StepPhoto"
import { WeekPaneContext, WeekStep, type WeekPane } from "~/features/onboarding/StepWeek"
import { PlanStep } from "~/features/onboarding/StepPlan"
import { CommitStep, DoneStep } from "~/features/onboarding/StepsFinish"
import { ActivityStep, BodyStep, PhaseStep, WeightStep } from "~/features/onboarding/StepsBody"
import { DevicesStep, useAppleHealthHere, WelcomeStep } from "~/features/onboarding/StepsIntro"
import { FrequencyStep, SplitStep, TrainingGoalStep } from "~/features/onboarding/StepsTraining"
import { clearDraft, clearResume, markResume, writeDraft } from "~/features/onboarding/store"
import { PLANNER_STEPS, PLANNER_STEP_INFO, plannerAction, useWeekPlanner } from "~/features/plan/WeekPlanner"
import { useAuthFlags } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { dayKeyOf } from "~/state/ActiveDate"
import { colors, rem } from "~/theme"
import { HubBackground } from "~/features/hub/HubBackground"
import { LIME_INK } from "~/features/hub/glass"
import { absoluteFill } from "~/ui/layout"
import { ease } from "~/ui/motion"

const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>

/** How long the outgoing step stays mounted to play its exit. */
const PANE_EXIT_MS = 240
/** Pause on the locked print before the wizard moves to its last screen. */
const SAVED_HOLD_MS = 950
/** The draft is written this long after the last change (a ruler being dragged changes it constantly). */
const DRAFT_WRITE_MS = 300

/** `.ob-pane` in and out: 460ms in from 28pt along the direction of travel, 220ms out 18pt the other way. */
const PANE_IN = { duration: 460, easing: ease, reduceMotion: ReduceMotion.System }
const PANE_OUT = { duration: 220, easing: Easing.in(Easing.ease), reduceMotion: ReduceMotion.System }
const PANE_IN_SHIFT = 28
const PANE_OUT_SHIFT = 18

/** Where the stage's content dissolves under the rail and above the action (`.ob-pane` mask). */
const FADE_TOP = rem(0.75)
const FADE_BOTTOM = rem(1)

const GUTTER = WIZARD_GUTTER

const STEP_VIEWS: Record<WizardStep, () => ReactElement | null> = {
  welcome: WelcomeStep,
  devices: DevicesStep,
  phase: PhaseStep,
  weight: WeightStep,
  body: BodyStep,
  activity: ActivityStep,
  plan: PlanStep,
  "training-goal": TrainingGoalStep,
  frequency: FrequencyStep,
  split: SplitStep,
  commit: CommitStep,
  done: DoneStep,
}

const stepIndex = (step: WizardStep) => WIZARD_STEPS.indexOf(step)
/** A pane's place in the order: the photo step sits between the welcome and the next step, the first week after the save. */
const paneIndex = (pane: PaneKey) =>
  pane === "photo" ? stepIndex("welcome") + 0.5 : pane === "week" ? stepIndex("commit") + 0.5 : stepIndex(pane)
/** The step the photo step leads to. */
const AFTER_PHOTO = WIZARD_STEPS[stepIndex("welcome") + 1]

type OnboardingWizardProps = {
  userId: string
  prefill: OnboardingPrefill
  /** The draft left on the device by an earlier run, unchecked (`restoreDraft` vets it). */
  storedDraft: unknown
  mode: WizardMode
  /** The overlay is fading out. */
  closing: boolean
  reloadPrefill: () => Promise<void>
  /** The plan was written to the profile. */
  onSaved: () => void
  onClose: (reason: "completed" | "dismissed") => void
}

export function OnboardingWizard({
  userId,
  prefill,
  storedDraft,
  mode,
  closing,
  reloadPrefill,
  onSaved,
  onClose,
}: OnboardingWizardProps) {
  const insets = useSafeAreaInsets()
  const backgroundOffset = useSharedValue(0)
  const { state } = useSession()
  const user = state.status === "signedIn" ? state.user : null
  const { accountLogin } = useAuthFlags()
  // A new profile (first run) made while accounts are on, still without a photo, gets the photo
  // step. Decided once, so the step doesn't vanish the moment its photo is saved.
  const [withPhoto] = useState(() => accountLogin && mode === "first" && !user?.avatarUrl)
  const [onPhoto, setOnPhoto] = useState(false)
  const onPhotoRef = useRef(false)
  // The first week, once the plan is saved.
  const [onWeek, setOnWeek] = useState(false)
  const onWeekRef = useRef(false)

  const [draft, setDraft] = useState<WizardDraft>(() => {
    const restored = restoreDraft(initialDraft(prefill), storedDraft)
    // A restored draft never lands past a step whose answer is still missing.
    const gap = firstIncompleteStep(restored, prefill)
    return gap && stepIndex(restored.step) > stepIndex(gap) ? { ...restored, step: gap } : restored
  })
  const [transition, setTransition] = useState<{ prev: PaneKey | null; dir: 1 | -1 }>({ prev: null, dir: 1 })
  // A review edit visits only the dependent preview, with Back to cancel.
  const [beforeEdit, setBeforeEdit] = useState<WizardDraft | null>(null)
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [saveError, setSaveError] = useState("")

  const draftRef = useRef(draft)
  const saveStateRef = useRef(saveState)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    saveStateRef.current = saveState
  }, [saveState])
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current)
    },
    [],
  )

  const step = draft.step
  /** What the stage shows: the step, or the photo step in front of the welcome. */
  const onStage: PaneKey = onPhoto ? "photo" : onWeek ? "week" : step
  const plan = useMemo(() => derivePlan(draft, prefill), [draft, prefill])

  /* ── persistence: survives the app being closed, and a provider sign-in ── */

  const persistNow = useCallback(() => {
    if (saveStateRef.current === "saved") return
    writeDraft(userId, draftRef.current)
    markResume(userId, mode)
  }, [mode, userId])

  const resumed = useCallback(() => clearResume(userId), [userId])

  useEffect(() => {
    if (saveState === "saved") return
    const timer = setTimeout(() => writeDraft(userId, draft), DRAFT_WRITE_MS)
    return () => clearTimeout(timer)
  }, [draft, saveState, userId])

  /* ── navigation ── */

  const update = useCallback((patch: Partial<WizardDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
  }, [])

  const goTo = useCallback((target: WizardStep) => {
    const from: PaneKey = onPhotoRef.current ? "photo" : onWeekRef.current ? "week" : draftRef.current.step
    if (from === target) return
    Keyboard.dismiss()
    onPhotoRef.current = false
    setOnPhoto(false)
    onWeekRef.current = false
    setOnWeek(false)
    draftRef.current = { ...draftRef.current, step: target }
    setTransition({ prev: from, dir: paneIndex(target) > paneIndex(from) ? 1 : -1 })
    setDraft((current) => ({ ...current, step: target }))
  }, [])

  /** The photo step, from the welcome (forward) or the step after it (back). The draft stays on the welcome meanwhile. */
  const goToPhoto = useCallback(() => {
    if (onPhotoRef.current) return
    const from = draftRef.current.step
    Keyboard.dismiss()
    onPhotoRef.current = true
    setOnPhoto(true)
    setTransition({ prev: from, dir: paneIndex("photo") > paneIndex(from) ? 1 : -1 })
    if (from !== "welcome") {
      draftRef.current = { ...draftRef.current, step: "welcome" }
      setDraft((current) => ({ ...current, step: "welcome" }))
    }
  }, [])

  /** The first week, from the saved plan. */
  const goToWeek = useCallback(() => {
    if (onWeekRef.current) return
    const from = draftRef.current.step
    onWeekRef.current = true
    setOnWeek(true)
    setTransition({ prev: from, dir: 1 })
  }, [])

  useEffect(() => {
    if (!transition.prev) return
    const timer = setTimeout(() => setTransition((current) => ({ ...current, prev: null })), PANE_EXIT_MS)
    return () => clearTimeout(timer)
  }, [transition])

  /* ── the first week ── */

  const week = useApi<WeekPlanResponse>(onWeek ? "/api/week-plan" : null, { staleTime: 0 })
  const logSaved = useLogSaved()
  const [planMode, setPlanMode] = useState<PlanMode>(() => normalizePlanMode(user?.planMode))
  const finishWeek = useCallback(async () => {
    // How the hub asks is recorded either way (Guide me unless changed); a failure only leaves the default.
    await apiSend("PATCH", "/api/user/plan-mode", { planMode }).catch(() => {})
    void logSaved()
    goTo("done")
  }, [goTo, logSaved, planMode])
  const planner = useWeekPlanner(week.data, () => void finishWeek(), "onboarding", { repeat: true })
  const weekPane: WeekPane = {
    planner,
    error: week.data == null && week.error ? week.error.message || "Couldn’t load your week." : "",
    retry: () => void week.refetch(),
    planMode,
    setPlanMode,
    skip: () => void finishWeek(),
  }

  const next = useCallback(() => {
    // The photo is optional: on from it whether or not one was chosen.
    if (onPhotoRef.current) {
      goTo(AFTER_PHOTO)
      return
    }
    const current = draftRef.current
    if (!isStepComplete(current.step, current, prefill)) return
    if (withPhoto && current.step === "welcome") {
      goToPhoto()
      return
    }
    if (beforeEdit) {
      if (current.step === "phase") return goTo("plan")
      if (current.step === "frequency" || current.step === "training-goal") return goTo("split")
      setBeforeEdit(null)
      return goTo("commit")
    }
    const following = WIZARD_STEPS[stepIndex(current.step) + 1]
    if (following) goTo(following)
  }, [beforeEdit, goTo, goToPhoto, prefill, withPhoto])

  const back = useCallback(() => {
    if (onPhotoRef.current) {
      goTo("welcome")
      return
    }
    // The plan is saved: back only steps through the week's own steps.
    if (onWeekRef.current) {
      if (planner && planner.stepIndex > 0) planner.back()
      return
    }
    const current = draftRef.current.step
    if (current === "done" || saveStateRef.current === "saving" || saveStateRef.current === "saved") return
    if (beforeEdit) {
      setDraft(beforeEdit)
      setBeforeEdit(null)
      goTo("commit")
      return
    }
    if (withPhoto && current === AFTER_PHOTO) {
      goToPhoto()
      return
    }
    const previous = WIZARD_STEPS[stepIndex(current) - 1]
    if (previous) goTo(previous)
  }, [beforeEdit, goTo, goToPhoto, planner, withPhoto])

  /* ── commit ── */

  const commit = useCallback(() => {
    if (saveStateRef.current === "saving" || saveStateRef.current === "saved") return
    const submission = buildSubmission(draftRef.current, prefill, dayKeyOf(new Date()))
    if (!submission) {
      setSaveError("Some answers are missing. Go back and check the earlier steps.")
      setSaveState("error")
      return
    }
    saveStateRef.current = "saving"
    setSaveState("saving")
    setSaveError("")
    void (async () => {
      try {
        await apiSend("POST", "/api/onboarding", submission)
        clearDraft(userId)
        clearResume(userId)
        saveStateRef.current = "saved"
        setSaveState("saved")
        onSaved()
        savedTimer.current = setTimeout(goToWeek, SAVED_HOLD_MS)
      } catch (caught) {
        saveStateRef.current = "error"
        setSaveError(caught instanceof Error ? caught.message : "Could not save your plan.")
        setSaveState("error")
      }
    })()
  }, [goToWeek, onSaved, prefill, userId])

  /* ── chrome ── */

  // After saving there is only the optional schedule to skip.
  const dismissible = mode !== "first" && saveState !== "saving" && saveState !== "saved" && step !== "done" && !onWeek
  const dismiss = useCallback(() => onClose("dismissed"), [onClose])
  const canGoBack = onWeek
    ? !planner?.saving && (planner?.stepIndex ?? 0) > 0
    : onPhoto || (step !== "welcome" && step !== "done" && saveState !== "saving" && saveState !== "saved")

  // Android's back: a step back, then Not now; the screens underneath never see it while setup is up.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack) back()
      else if (dismissible) dismiss()
      return true
    })
    return () => subscription.remove()
  }, [back, canGoBack, dismiss, dismissible])

  const complete = onWeek ? planner != null && !planner.saving : onPhoto || isStepComplete(step, draft, prefill)
  const [appleHealthOn] = useAppleHealthHere(userId)
  const anyWearable =
    prefill.wearables.googleHealth.connected ||
    prefill.wearables.garmin.connected ||
    prefill.wearables.others.length > 0 ||
    appleHealthOn === true
  const weightUnchanged = prefill.weight != null && Math.abs(prefill.weight.value - draft.weight) < 0.05

  const action: { label: string; onPress: () => void; hidden?: boolean } | null = (() => {
    if (onPhoto) return { label: user?.avatarUrl ? "Continue" : "Skip for now", onPress: next }
    if (onWeek) {
      if (!planner) return { label: "Continue", onPress: weekPane.skip, hidden: true }
      const next = plannerAction(planner)
      return { label: next.label, onPress: next.onPress }
    }
    if (beforeEdit) {
      const label = step === "phase" ? "Check targets"
        : step === "training-goal" || step === "frequency" ? "Check split" : "Return to review"
      return { label, onPress: next }
    }
    switch (step) {
      case "welcome":
        return { label: mode === "first" ? "Build my plan" : "Review my plan", onPress: next }
      case "devices":
        return { label: anyWearable ? "Continue" : "Skip for now", onPress: next }
      case "weight":
        return { label: weightUnchanged ? "Confirm weight" : "Continue", onPress: next }
      case "activity":
        return { label: "See my targets", onPress: next }
      case "plan":
        return { label: "Use this plan", onPress: next, hidden: !draft.planRevealed }
      case "split":
        return { label: "Review my plan", onPress: next }
      case "commit":
        return null
      case "done":
        return { label: "Enter theGRID", onPress: () => onClose("completed") }
      default:
        return { label: "Continue", onPress: next }
    }
  })()

  const area = paneArea(onStage)
  // Saving ends the plan sequence. Week planning has its own optional sequence.
  const progressSteps = onWeek
    ? PLANNER_STEPS.map((key) => ({ key, color: PLANNER_STEP_INFO[key].color }))
    : [...(withPhoto ? ["photo" as const] : []), ...PROGRESS_STEPS].map((key) => ({ key, color: LIME_INK }))
  const position = onWeek ? (planner?.stepIndex ?? 0) + 1 : progressSteps.findIndex(({ key }) => key === onStage) + 1
  const counter = beforeEdit ? "Editing" : onStage === "welcome" ? "Plan setup" : onStage === "done" ? "Complete"
    : [position, progressSteps.length].map((n) => String(n).padStart(2, "0")).join(" / ")

  const context: WizardContextValue = {
    userId,
    draft,
    update,
    prefill,
    reloadPrefill,
    plan,
    mode,
    next,
    back,
    editFromReview: (target) => {
      setBeforeEdit(draft)
      setSaveError("")
      setSaveState("idle")
      goTo(target)
    },
    persistNow,
    resumed,
    saveState,
    saveError,
    commit,
  }

  const panes: PaneKey[] = transition.prev && transition.prev !== onStage ? [transition.prev, onStage] : [onStage]
  const actionHidden = !action || action.hidden === true

  /* ── the overlay's own arrival and leaving (`.ob-root`, `.ob-card`) ── */

  const shown = useSharedValue(0)
  const arrive = useSharedValue(0)
  const leave = useSharedValue(0)
  useEffect(() => {
    if (closing) {
      shown.value = withTiming(0, { duration: 420, easing: Easing.ease, reduceMotion: ReduceMotion.System })
      leave.value = withTiming(1, { duration: 420, easing: ease, reduceMotion: ReduceMotion.System })
    } else {
      leave.value = 0
      shown.value = withTiming(1, { duration: 380, easing: Easing.ease, reduceMotion: ReduceMotion.System })
      arrive.value = withDelay(60, withTiming(1, { duration: 560, easing: ease, reduceMotion: ReduceMotion.System }))
    }
  }, [arrive, closing, leave, shown])
  const rootStyle = useAnimatedStyle(() => ({ opacity: shown.value }))
  // In: up from 14pt below and a hair small. Out: a hair small again, as the whole overlay fades.
  const frameStyle = useAnimatedStyle(() => ({
    opacity: arrive.value,
    transform: [{ translateY: 14 * (1 - arrive.value) }, { scale: 0.985 + 0.015 * arrive.value - 0.015 * leave.value }],
  }))

  /* ── the stage's soft top and bottom edges ── */

  const [stageHeight, setStageHeight] = useState(0)
  const onStageLayout = (event: LayoutChangeEvent) => setStageHeight(Math.round(event.nativeEvent.layout.height))
  const fadeTop = stageHeight > 0 ? Math.min(0.2, FADE_TOP / stageHeight) : 0.02
  const fadeBottom = stageHeight > 0 ? Math.max(0.8, 1 - FADE_BOTTOM / stageHeight) : 0.98

  const stagePanes = panes.map((pane) => (
    <Pane key={pane} step={pane} active={pane === onStage} dir={transition.dir} />
  ))

  return (
    <Animated.View
      style={[styles.root, rootStyle]}
      pointerEvents={closing ? "none" : "auto"}
      accessibilityViewIsModal
      accessibilityLabel="Set up your plan"
    >
      <HubBackground scrolled={backgroundOffset} />

      <Animated.View
        style={[
          styles.frame,
          {
            paddingTop: insets.top,
            paddingLeft: insets.left + GUTTER,
            paddingRight: insets.right + GUTTER,
            paddingBottom: Math.max(insets.bottom, rem(1)),
          },
          frameStyle,
        ]}
      >
        <WizardHeader
          editing={beforeEdit != null}
          onBack={canGoBack ? back : undefined}
          counter={counter}
          close={
            onWeek && !planner?.saving
              ? { text: "Skip schedule", label: "Skip planning for now", onPress: weekPane.skip, skip: true }
              : dismissible && !beforeEdit
              ? {
                  text: mode === "redo" ? "Close" : "Not now",
                  label: mode === "redo" ? "Close without saving" : "Not now",
                  onPress: dismiss,
                }
              : null
          }
        />

        {onStage !== "welcome" && onStage !== "done" && (
          <WizardProgress
            steps={progressSteps}
            position={position}
            current
            label={onWeek ? "Schedule progress" : "Setup progress"}
            valueText={`Step ${position} of ${progressSteps.length}, ${area.chapter}`}
          />
        )}

        <WizardProvider value={context}>
          <WeekPaneContext.Provider value={weekPane}>
            <View style={styles.stage} onLayout={onStageLayout}>
              {Platform.OS === "web" ? (
                stagePanes
              ) : (
                <MaskedView
                  style={styles.stageMask}
                  maskElement={
                    <Fade
                      colors={["transparent", "#000", "#000", "transparent"]}
                      locations={[0, fadeTop, fadeBottom, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                  }
                >
                  {stagePanes}
                </MaskedView>
              )}
            </View>
          </WeekPaneContext.Provider>
        </WizardProvider>

        <Action
          label={action?.label ?? "Continue"}
          onPress={action?.onPress}
          hidden={actionHidden}
          complete={complete}
          secondary={onPhoto ? !user?.avatarUrl : onStage === "devices" && !anyWearable}
          arrow={onStage !== "done"}
        />
      </Animated.View>
    </Animated.View>
  )
}

/* ─── pieces ─────────────────────────────────────────────── */

/** One step's pane. The outgoing one stays a moment to slide out; the incoming one slides in. */
function Pane({ step, active, dir }: { step: PaneKey; active: boolean; dir: 1 | -1 }) {
  const week = useContext(WeekPaneContext)
  const StepView = step === "photo" ? PhotoStep : step === "week" ? WeekStep : STEP_VIEWS[step]
  const opacity = useSharedValue(0)
  const shift = useSharedValue(PANE_IN_SHIFT * dir)
  useEffect(() => {
    if (active) {
      opacity.value = withTiming(1, PANE_IN)
      shift.value = withTiming(0, PANE_IN)
    } else {
      opacity.value = withTiming(0, PANE_OUT)
      shift.value = withTiming(-PANE_OUT_SHIFT * dir, PANE_OUT)
    }
  }, [active, dir, opacity, shift])
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateX: shift.value }] }))
  return (
    <Animated.View
      style={[styles.pane, style]}
      pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
    >
      <AreaProvider step={step}>
        <ScrollView
          key={step === "week" ? week?.planner?.step : step}
          style={styles.paneScroll}
          contentContainerStyle={styles.paneContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
        >
          <StepView />
        </ScrollView>
      </AreaProvider>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Clipped: a pane sliding in from the side never reaches past the screen edge.
  root: { ...absoluteFill, zIndex: 140, overflow: "hidden", backgroundColor: colors.background },
  frame: { flex: 1, width: "100%", maxWidth: rem(32) + 2 * GUTTER, alignSelf: "center" },
  // Full width, past the chrome's inset, so a card's glow is not cut at the gutter.
  stage: { flex: 1, minHeight: 0, marginHorizontal: -GUTTER },
  stageMask: { flex: 1 },
  pane: { ...absoluteFill },
  paneScroll: { flex: 1 },
  paneContent: { flexGrow: 1, paddingHorizontal: GUTTER },
})
