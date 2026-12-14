/**
 * Plan setup: the full-screen wizard. Port of src/components/onboarding/OnboardingWizard.tsx.
 *
 * The web floats it as a glass card over the page; here, like the hub, the
 * glass is the page itself: the hub's background, its header row (wordmark,
 * Not now, avatar), the hub rail (back, area dot, chapter, counter), one pill
 * per step in that step's area colour, the step, and the step's action. The
 * outgoing step stays mounted for a moment to slide out as the next slides in.
 *
 * A profile just made with an account also gets the app's photo step after the
 * welcome (./StepPhoto): a pane of the wizard's own, around the shared steps.
 */
import MaskedViewClass from "@react-native-masked-view/masked-view"
import { LinearGradient as Fade } from "expo-linear-gradient"
import { ArrowRight, ChevronLeft, X } from "lucide-react-native"
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactElement } from "react"
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewProps,
} from "react-native"
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg"

import type { OnboardingPrefill } from "@/lib/onboarding/types"
import {
  WIZARD_STEPS,
  buildSubmission,
  derivePlan,
  firstIncompleteStep,
  initialDraft,
  isStepComplete,
  restoreDraft,
  selectedSplit,
  type WizardDraft,
  type WizardStep,
} from "@/lib/onboarding/wizard"
import { TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"

import { Avatar } from "~/components/Avatar"
import { apiSend } from "~/data/query"
import { PROGRESS_STEPS, paneArea, type PaneKey } from "~/features/onboarding/areas"
import {
  AreaProvider,
  Tick,
  WizardProvider,
  type SaveState,
  type WizardContextValue,
  type WizardMode,
} from "~/features/onboarding/parts"
import { PhotoStep } from "~/features/onboarding/StepPhoto"
import { PlanStep } from "~/features/onboarding/StepPlan"
import { CommitStep, DoneStep } from "~/features/onboarding/StepsFinish"
import { ActivityStep, BodyStep, PhaseStep, WeightStep } from "~/features/onboarding/StepsBody"
import { DevicesStep, WelcomeStep } from "~/features/onboarding/StepsIntro"
import { FrequencyStep, SplitStep, TrainingGoalStep } from "~/features/onboarding/StepsTraining"
import { clearDraft, clearResume, markResume, writeDraft } from "~/features/onboarding/store"
import { useAuthFlags } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { dayKeyOf } from "~/state/ActiveDate"
import { UI_SCALE, alpha, colors, fg, mutedFg, radius, rem, sp, tint, wash, white } from "~/theme"
import { AppBackground, TopGrid } from "~/ui/AppBackground"
import { absoluteFill } from "~/ui/layout"
import { ease, enter, exit, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, kellySlab } from "~/ui/Text"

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

/** Header row height under the status bar, the hub's HUB_BAR. */
const BAR = sp(14)
/** The chrome's inset from the screen edge: the web card's 0.5rem plus its px-3. */
const GUTTER = sp(5)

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
/** A pane's place in the order: the photo step sits between the welcome and the next step. */
const paneIndex = (pane: PaneKey) => (pane === "photo" ? stepIndex("welcome") + 0.5 : stepIndex(pane))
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
  const { state } = useSession()
  const user = state.status === "signedIn" ? state.user : null
  const { accountLogin } = useAuthFlags()
  // A new profile (first run) made while accounts are on, still without a photo, gets the photo
  // step. Decided once, so the step doesn't vanish the moment its photo is saved.
  const [withPhoto] = useState(() => accountLogin && mode === "first" && !user?.avatarUrl)
  const [onPhoto, setOnPhoto] = useState(false)
  const onPhotoRef = useRef(false)

  const [draft, setDraft] = useState<WizardDraft>(() => {
    const restored = restoreDraft(initialDraft(prefill), storedDraft)
    // A restored draft never lands past a step whose answer is still missing.
    const gap = firstIncompleteStep(restored, prefill)
    return gap && stepIndex(restored.step) > stepIndex(gap) ? { ...restored, step: gap } : restored
  })
  const [transition, setTransition] = useState<{ prev: PaneKey | null; dir: 1 | -1 }>({ prev: null, dir: 1 })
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
  const onStage: PaneKey = onPhoto ? "photo" : step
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
    const from: PaneKey = onPhotoRef.current ? "photo" : draftRef.current.step
    if (from === target) return
    Keyboard.dismiss()
    onPhotoRef.current = false
    setOnPhoto(false)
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

  useEffect(() => {
    if (!transition.prev) return
    const timer = setTimeout(() => setTransition((current) => ({ ...current, prev: null })), PANE_EXIT_MS)
    return () => clearTimeout(timer)
  }, [transition])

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
    const following = WIZARD_STEPS[stepIndex(current.step) + 1]
    if (following) goTo(following)
  }, [goTo, goToPhoto, prefill, withPhoto])

  const back = useCallback(() => {
    if (onPhotoRef.current) {
      goTo("welcome")
      return
    }
    const current = draftRef.current.step
    if (current === "done" || saveStateRef.current === "saving" || saveStateRef.current === "saved") return
    if (withPhoto && current === AFTER_PHOTO) {
      goToPhoto()
      return
    }
    const previous = WIZARD_STEPS[stepIndex(current) - 1]
    if (previous) goTo(previous)
  }, [goTo, goToPhoto, withPhoto])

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
        savedTimer.current = setTimeout(() => goTo("done"), SAVED_HOLD_MS)
      } catch (caught) {
        saveStateRef.current = "error"
        setSaveError(caught instanceof Error ? caught.message : "Could not save your plan.")
        setSaveState("error")
      }
    })()
  }, [goTo, onSaved, prefill, userId])

  /* ── chrome ── */

  const dismissible = mode !== "first" && saveState !== "saving" && step !== "done"
  const dismiss = useCallback(() => onClose("dismissed"), [onClose])
  const canGoBack = onPhoto || (step !== "welcome" && step !== "done" && saveState !== "saving" && saveState !== "saved")

  // Android's back: a step back, then Not now; the screens underneath never see it while setup is up.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack) back()
      else if (dismissible) dismiss()
      return true
    })
    return () => subscription.remove()
  }, [back, canGoBack, dismiss, dismissible])

  const complete = onPhoto || isStepComplete(step, draft, prefill)
  const anyWearable =
    prefill.wearables.googleHealth.connected || prefill.wearables.garmin.connected || prefill.wearables.others.length > 0
  const weightUnchanged = prefill.weight != null && Math.abs(prefill.weight.value - draft.weight) < 0.05

  const action: { label: string; onPress: () => void; hidden?: boolean } | null = (() => {
    if (onPhoto) return { label: user?.avatarUrl ? "Continue" : "Skip for now", onPress: next }
    switch (step) {
      case "welcome":
        return { label: mode === "first" ? "Get started" : mode === "returning" ? "Tune my plan" : "Start", onPress: next }
      case "devices":
        return { label: anyWearable ? "Continue" : "Skip for now", onPress: next }
      case "weight":
        return { label: weightUnchanged ? "Yes, that is right" : "Continue", onPress: next }
      case "plan":
        return { label: "Use this plan", onPress: next, hidden: !draft.planRevealed }
      case "split":
        return { label: `Train ${TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)].label}`, onPress: next }
      case "commit":
        return null
      case "done":
        return { label: "Enter theGRID", onPress: () => onClose("completed") }
      default:
        return { label: "Continue", onPress: next }
    }
  })()

  const area = paneArea(onStage)
  // The steps that count toward progress, the photo step first when there is one.
  const progressSteps: PaneKey[] = withPhoto ? ["photo", ...PROGRESS_STEPS] : PROGRESS_STEPS
  // Position among the steps that count: 0 on the welcome, all of them on the last screen.
  const position = onStage === "done" ? progressSteps.length : progressSteps.indexOf(onStage) + 1
  const counter =
    onStage === "welcome"
      ? `${progressSteps.length} steps`
      : onStage === "done"
        ? "Set"
        : `${String(position).padStart(2, "0")} / ${progressSteps.length}`

  const context: WizardContextValue = {
    draft,
    update,
    prefill,
    reloadPrefill,
    plan,
    mode,
    next,
    back,
    goTo,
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
      <AppBackground />
      <StillTopGrid />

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
        {/* The hub's header row: wordmark, Not now, avatar. */}
        <View style={styles.header}>
          <View accessibilityRole="header" accessibilityLabel="THEGRID">
            <Wordmark />
          </View>
          <View style={styles.headerEnd}>
            {dismissible ? (
              <Animated.View entering={enter.fade} exiting={exit.fade}>
                <Press
                  onPress={dismiss}
                  feedback="light"
                  hitSlop={6}
                  accessibilityLabel={mode === "redo" ? "Close without saving" : "Not now"}
                  style={styles.notNow}
                >
                  <T v="xs" w="semibold" c={colors.mutedForeground}>
                    {mode === "redo" ? "Close" : "Not now"}
                  </T>
                  <X size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2.2} />
                </Press>
              </Animated.View>
            ) : null}
          </View>
          {user ? (
            <View style={styles.avatar} accessible accessibilityLabel={user.name}>
              {user.avatarUrl ? (
                <Avatar profile={user} size={sp(8)} />
              ) : (
                <T v="sm" w="bold">
                  {user.name.charAt(0).toUpperCase()}
                </T>
              )}
            </View>
          ) : null}
        </View>

        {/* The hub's rail: back chevron, status dot and where you are. */}
        <View style={styles.rail}>
          <Pressable
            onPress={back}
            disabled={!canGoBack}
            accessibilityRole="button"
            accessibilityLabel={canGoBack ? `Back. ${area.chapter}` : area.chapter}
            accessibilityState={{ disabled: !canGoBack }}
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
            style={styles.railBack}
          >
            <BackChevron shown={canGoBack} />
            <AreaDot color={area.color} />
            <Tick value={area.chapter} style={styles.chapter}>
              <T v="hudTitle" c={fg(0.85)} numberOfLines={1}>
                {area.chapter}
              </T>
            </Tick>
          </Pressable>
          <Tick value={counter} style={styles.counter}>
            <T v="hudLabel" tabular importantForAccessibility="no" accessibilityElementsHidden>
              {counter}
            </T>
          </Tick>
        </View>

        <View
          style={styles.progress}
          accessibilityRole="progressbar"
          accessibilityLabel="Setup progress"
          accessibilityValue={{
            min: 0,
            max: progressSteps.length,
            now: position,
            text:
              onStage === "welcome"
                ? "Not started"
                : onStage === "done"
                  ? "Finished"
                  : `Step ${position} of ${progressSteps.length}: ${area.chapter}`,
          }}
        >
          {progressSteps.map((item, index) => (
            <Segment
              key={item}
              color={paneArea(item).color}
              on={index < position}
              current={index === position - 1 && onStage !== "done"}
            />
          ))}
        </View>

        <WizardProvider value={context}>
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
        </WizardProvider>

        <Action
          label={action?.label ?? "Continue"}
          onPress={action?.onPress}
          hidden={actionHidden}
          complete={complete}
          color={area.color}
          arrow={onStage !== "done"}
        />
      </Animated.View>
    </Animated.View>
  )
}

/* ─── pieces ─────────────────────────────────────────────── */

/** THEGRID in Kelly Slab with the glass gradient and the accent underline, as in the hub header. */
function Wordmark() {
  const { width } = useWindowDimensions()
  const size = width / UI_SCALE >= 430 ? rem(1.125) : rem(1)
  const wordWidth = size * 4.75
  const height = size * 1.45
  return (
    <Svg width={wordWidth} height={height}>
      <Defs>
        <LinearGradient id="obWordmark" x1="0" y1="0" x2="0.5" y2="1">
          <Stop offset="0" stopColor="#f1f3f6" stopOpacity={0.96} />
          <Stop offset="0.38" stopColor="#d2d53a" />
          <Stop offset="1" stopColor="#a6adb8" stopOpacity={0.92} />
        </LinearGradient>
      </Defs>
      <SvgText
        x={0}
        y={size * 0.98}
        fontFamily={kellySlab}
        fontSize={size}
        fontWeight="600"
        letterSpacing={size * -0.03}
        fill="url(#obWordmark)"
      >
        THEGRID
      </SvgText>
      <Rect x={0} y={size * 1.2} width={wordWidth - size * 0.3} height={2} rx={1} fill={colors.primary} />
    </Svg>
  )
}

/** The hub's top grid at rest: setup never scrolls the page, so it stays whole. */
function StillTopGrid() {
  const still = useSharedValue(0)
  return <TopGrid scrolled={still} />
}

const CHEVRON = sp(3.5)

/** The rail's back chevron: folds away where there is nothing to go back to. */
function BackChevron({ shown }: { shown: boolean }) {
  const open = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    open.value = withTiming(shown ? 1 : 0, { duration: 300, easing: ease, reduceMotion: ReduceMotion.System })
  }, [open, shown])
  const style = useAnimatedStyle(() => ({ width: CHEVRON * open.value, opacity: open.value }))
  return (
    <Animated.View style={[styles.chevron, style]}>
      <ChevronLeft size={CHEVRON} color={mutedFg(0.55)} strokeWidth={2.2} />
    </Animated.View>
  )
}

/** `.ob-dot`: the area's colour, glowing, breathing every 2.5s. */
function AreaDot({ color }: { color: string }) {
  const reduced = useMotionReduced()
  const glow = useSharedValue(1)
  useEffect(() => {
    if (reduced) {
      cancelAnimation(glow)
      glow.value = 1
      return
    }
    const half = { duration: 1250, easing: Easing.inOut(Easing.ease) }
    glow.value = 0.55
    glow.value = withRepeat(withSequence(withTiming(1, half), withTiming(0.55, half)), -1)
    return () => cancelAnimation(glow)
  }, [glow, reduced])
  const style = useAnimatedStyle(() => ({ opacity: glow.value }))
  return (
    <Animated.View
      style={[
        styles.dot,
        { backgroundColor: color, boxShadow: `0 0 12px ${wash(color, 55)}, 0 0 24px ${wash(color, 28)}` },
        style,
      ]}
    />
  )
}

/** One progress pill, filled in its step's colour; the current one glows. */
function Segment({ color, on, current }: { color: string; on: boolean; current: boolean }) {
  const fill = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    fill.value = withTiming(on ? 1 : 0, { duration: 520, easing: ease, reduceMotion: ReduceMotion.System })
  }, [fill, on])
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }))
  return (
    <View style={[styles.segment, current && { boxShadow: `0 0 10px -1px ${wash(color, 60)}` }]}>
      <View style={styles.segmentTrack}>
        <Animated.View style={[styles.segmentFill, { backgroundColor: color }, style]} />
      </View>
    </View>
  )
}

/** One step's pane. The outgoing one stays a moment to slide out; the incoming one slides in. */
function Pane({ step, active, dir }: { step: PaneKey; active: boolean; dir: 1 | -1 }) {
  const StepView = step === "photo" ? PhotoStep : STEP_VIEWS[step]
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

/** `.ob-cta`: the step's action, tinted glass in the step's colour, with one pass of light when it becomes ready. */
function Action({
  label,
  onPress,
  hidden,
  complete,
  color,
  arrow,
}: {
  label: string
  onPress?: () => void
  hidden: boolean
  complete: boolean
  color: string
  arrow: boolean
}) {
  const reduced = useMotionReduced()
  const ready = !hidden && complete
  const ink = tint(color, 72)
  const background = wash(color, 13)
  const border = wash(color, 34)

  // Press already dims a disabled button to half; this takes it the rest of the way to the web's .38.
  const visible = useSharedValue(hidden ? 0 : ready ? 1 : 0.76)
  useEffect(() => {
    visible.value = withTiming(hidden ? 0 : ready ? 1 : 0.76, {
      duration: hidden ? 300 : 220,
      easing: Easing.ease,
      reduceMotion: ReduceMotion.System,
    })
  }, [hidden, ready, visible])

  // The area colour moves with the step (background and border, 180ms).
  const tone = useSharedValue(background)
  const edge = useSharedValue(border)
  useEffect(() => {
    tone.value = withTiming(background, { duration: 180, reduceMotion: ReduceMotion.System })
    edge.value = withTiming(border, { duration: 180, reduceMotion: ReduceMotion.System })
  }, [background, border, edge, tone])

  const [width, setWidth] = useState(0)
  const sheen = useSharedValue(-1.2)
  useEffect(() => {
    cancelAnimation(sheen)
    sheen.value = -1.2
    if (!ready || reduced) return
    sheen.value = withDelay(200, withTiming(1.2, { duration: 900, easing: Easing.out(Easing.ease) }))
  }, [ready, reduced, sheen])

  const wrapStyle = useAnimatedStyle(() => ({ opacity: visible.value }))
  const surface = useAnimatedStyle(() => ({ backgroundColor: tone.value, borderColor: edge.value }))
  const sheenStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sheen.value * width }] }))

  return (
    <Animated.View style={[styles.actionRow, wrapStyle]} pointerEvents={hidden ? "none" : "auto"}>
      <Press
        onPress={() => onPress?.()}
        disabled={!ready}
        feedback="light"
        pressedScale={0.985}
        accessibilityLabel={label}
        accessibilityState={{ disabled: !ready }}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
        accessibilityElementsHidden={hidden}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.actionPress}
      >
        <Animated.View
          style={[styles.action, { boxShadow: `inset 0 1px 0 ${white(0.07)}, 0 0 26px -10px ${wash(color, 70)}` }, surface]}
        >
          <View style={styles.actionClip} pointerEvents="none">
            <Animated.View style={[styles.sheen, { width }, sheenStyle]} />
          </View>
          <Tick value={label}>
            <T size={rem(0.9375)} w="semibold" c={ink} numberOfLines={1}>
              {label}
            </T>
          </Tick>
          {arrow ? <ArrowRight size={sp(4)} color={ink} strokeWidth={2.2} /> : null}
        </Animated.View>
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Clipped: a pane sliding in from the side never reaches past the screen edge.
  root: { ...absoluteFill, zIndex: 140, overflow: "hidden", backgroundColor: colors.background },
  frame: { flex: 1, width: "100%", maxWidth: rem(32) + 2 * GUTTER, alignSelf: "center" },
  header: {
    height: BAR,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
    marginBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  headerEnd: { flex: 1, minWidth: 0, flexDirection: "row", justifyContent: "flex-end" },
  notNow: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  avatar: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: alpha(colors.primary, 0.7),
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#12161b",
    boxShadow: `0 0 10px ${alpha(colors.primary, 0.22)}`,
  },
  rail: {
    height: sp(7),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
    marginBottom: sp(1.5),
  },
  railBack: { flexShrink: 1, minWidth: 0, height: sp(7), flexDirection: "row", alignItems: "center", gap: sp(2) },
  chevron: { height: CHEVRON, overflow: "hidden", alignItems: "flex-start" },
  dot: { width: rem(0.5625), height: rem(0.5625), borderRadius: 9999 },
  chapter: { flexShrink: 1, minWidth: 0 },
  counter: { marginLeft: "auto" },
  progress: { flexDirection: "row", gap: 3, paddingHorizontal: sp(0.5), marginBottom: sp(1) },
  segment: { flex: 1, minWidth: 0, height: rem(0.3125), borderRadius: 999 },
  segmentTrack: { flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: white(0.08) },
  segmentFill: { flex: 1, borderRadius: 999, transformOrigin: "left" },
  // Full width, past the chrome's inset, so a card's glow is not cut at the gutter.
  stage: { flex: 1, minHeight: 0, marginHorizontal: -GUTTER },
  stageMask: { flex: 1 },
  pane: { ...absoluteFill },
  paneScroll: { flex: 1 },
  paneContent: { flexGrow: 1, paddingHorizontal: GUTTER },
  actionRow: { paddingHorizontal: sp(0.5), paddingTop: sp(1.5) },
  actionPress: { borderRadius: radius.xl * 1.25 },
  action: {
    minHeight: rem(3),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    paddingHorizontal: sp(4),
    borderRadius: radius.xl * 1.25,
    borderWidth: 1,
  },
  actionClip: { ...absoluteFill, overflow: "hidden", borderRadius: radius.xl * 1.25 },
  sheen: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundImage: "linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.16) 50%, transparent 62%)",
  },
})
