"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { ArrowRight, ChevronLeft, X } from "lucide-react"
import { apiFetch } from "@/lib/api-fetch"
import { cn, formatDate, glassPanelClass } from "@/lib/utils"
import { useUser } from "@/context/UserContext"
import { HubCardBackdrop } from "@/components/hub/HubCardBackdrop"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { PROGRESS_STEPS, STEP_AREA } from "@/components/onboarding/areas"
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
import {
  WizardProvider,
  type SaveState,
  type WizardContextValue,
  type WizardMode,
} from "@/components/onboarding/parts"
import { DevicesStep, WelcomeStep } from "@/components/onboarding/StepsIntro"
import { ActivityStep, BodyStep, PhaseStep, WeightStep } from "@/components/onboarding/StepsBody"
import { PlanStep } from "@/components/onboarding/StepPlan"
import { FrequencyStep, SplitStep, TrainingGoalStep } from "@/components/onboarding/StepsTraining"
import { CommitStep, DoneStep } from "@/components/onboarding/StepsFinish"
import "./onboarding.css"

/** How long the outgoing step stays mounted to play its exit. */
const PANE_EXIT_MS = 240
/** Pause on the locked print before the wizard moves to its last screen. */
const SAVED_HOLD_MS = 950

const STEP_VIEWS: Record<WizardStep, () => ReactNode> = {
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

export function onboardingDraftKey(userId: string): string {
  return `theGRID_onboardingDraft_${userId}`
}

/** Set before a health-provider sign-in leaves the app, so the wizard reopens on return. */
export function onboardingResumeKey(userId: string): string {
  return `theGRID_onboardingResume_${userId}`
}

function readStoredDraft(key: string): unknown {
  try {
    const raw = sessionStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

type OnboardingWizardProps = {
  userId: string
  prefill: OnboardingPrefill
  mode: WizardMode
  /** The overlay is fading out. */
  closing: boolean
  wearableNotice: WizardContextValue["wearableNotice"]
  reloadPrefill: () => Promise<void>
  /** The plan was written to the profile. */
  onSaved: () => void
  onClose: (reason: "completed" | "dismissed") => void
}

export function OnboardingWizard({
  userId,
  prefill,
  mode,
  closing,
  wearableNotice,
  reloadPrefill,
  onSaved,
  onClose,
}: OnboardingWizardProps) {
  const storageKey = onboardingDraftKey(userId)

  const [draft, setDraft] = useState<WizardDraft>(() => {
    const restored = restoreDraft(initialDraft(prefill), readStoredDraft(storageKey))
    // A restored draft never lands past a step whose answer is still missing.
    const gap = firstIncompleteStep(restored, prefill)
    return gap && stepIndex(restored.step) > stepIndex(gap) ? { ...restored, step: gap } : restored
  })
  const [transition, setTransition] = useState<{ prev: WizardStep | null; dir: 1 | -1 }>({
    prev: null,
    dir: 1,
  })
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [saveError, setSaveError] = useState("")

  const draftRef = useRef(draft)
  const saveStateRef = useRef(saveState)
  const stageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    saveStateRef.current = saveState
  }, [saveState])

  const step = draft.step
  const plan = useMemo(() => derivePlan(draft, prefill), [draft, prefill])

  /* ── persistence: survives a reload and a provider sign-in ── */

  const persistNow = useCallback(() => {
    if (saveStateRef.current === "saved") return
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(draftRef.current))
      sessionStorage.setItem(onboardingResumeKey(userId), JSON.stringify({ mode, at: Date.now() }))
    } catch {
      /* private mode: the wizard still works, it just will not resume */
    }
  }, [mode, storageKey, userId])

  useEffect(() => {
    if (saveState === "saved") return
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(draft))
    } catch {
      /* see persistNow */
    }
  }, [draft, saveState, storageKey])

  /* ── navigation ── */

  const update = useCallback((patch: Partial<WizardDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
  }, [])

  const goTo = useCallback((target: WizardStep) => {
    const from = draftRef.current.step
    if (from === target) return
    draftRef.current = { ...draftRef.current, step: target }
    setTransition({ prev: from, dir: stepIndex(target) > stepIndex(from) ? 1 : -1 })
    setDraft((current) => ({ ...current, step: target }))
  }, [])

  useEffect(() => {
    if (!transition.prev) return
    const timer = window.setTimeout(
      () => setTransition((current) => ({ ...current, prev: null })),
      PANE_EXIT_MS,
    )
    return () => window.clearTimeout(timer)
  }, [transition])

  const next = useCallback(() => {
    const current = draftRef.current
    if (!isStepComplete(current.step, current, prefill)) return
    const following = WIZARD_STEPS[stepIndex(current.step) + 1]
    if (following) goTo(following)
  }, [goTo, prefill])

  const back = useCallback(() => {
    const current = draftRef.current.step
    if (current === "done" || saveStateRef.current === "saving" || saveStateRef.current === "saved") return
    const previous = WIZARD_STEPS[stepIndex(current) - 1]
    if (previous) goTo(previous)
  }, [goTo])

  // Move focus to the new step's title so keyboards and screen readers follow.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      stageRef.current
        ?.querySelector<HTMLElement>('[data-phase="in"] [data-step-title]')
        ?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [step])

  /* ── commit ── */

  const commit = useCallback(() => {
    if (saveStateRef.current === "saving" || saveStateRef.current === "saved") return
    const submission = buildSubmission(draftRef.current, prefill, formatDate(new Date()))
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
        const response = await apiFetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(submission),
        })
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        if (!response.ok) throw new Error(data.error || "Could not save your plan.")
        try {
          sessionStorage.removeItem(storageKey)
        } catch {
          /* nothing to clear */
        }
        saveStateRef.current = "saved"
        setSaveState("saved")
        onSaved()
        window.setTimeout(() => goTo("done"), SAVED_HOLD_MS)
      } catch (caught) {
        saveStateRef.current = "error"
        setSaveError(caught instanceof Error ? caught.message : "Could not save your plan.")
        setSaveState("error")
      }
    })()
  }, [goTo, onSaved, prefill, storageKey])

  /* ── chrome ── */

  const dismissible = mode !== "first" && saveState !== "saving" && step !== "done"
  const dismiss = useCallback(() => onClose("dismissed"), [onClose])

  useEffect(() => {
    if (!dismissible) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [dismiss, dismissible])

  const complete = isStepComplete(step, draft, prefill)
  const anyWearable =
    prefill.wearables.googleHealth.connected ||
    prefill.wearables.garmin.connected ||
    prefill.wearables.others.length > 0
  const weightUnchanged =
    prefill.weight != null && Math.abs(prefill.weight.value - draft.weight) < 0.05

  const action: { label: string; onClick: () => void; hidden?: boolean } | null = (() => {
    switch (step) {
      case "welcome":
        return {
          label: mode === "first" ? "Get started" : mode === "returning" ? "Tune my plan" : "Start",
          onClick: next,
        }
      case "devices":
        return { label: anyWearable ? "Continue" : "Skip for now", onClick: next }
      case "weight":
        return { label: weightUnchanged ? "Yes, that is right" : "Continue", onClick: next }
      case "plan":
        return { label: "Use this plan", onClick: next, hidden: !draft.planRevealed }
      case "split":
        return {
          label: `Train ${TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)].label}`,
          onClick: next,
        }
      case "commit":
        return null
      case "done":
        return { label: "Enter theGRID", onClick: () => onClose("completed") }
      default:
        return { label: "Continue", onClick: next }
    }
  })()

  const { user } = useUser()
  const area = STEP_AREA[step]
  const canGoBack =
    step !== "welcome" && step !== "done" && saveState !== "saving" && saveState !== "saved"
  // Position among the steps that count: 0 on the welcome, all of them on the last screen.
  const position = step === "done" ? PROGRESS_STEPS.length : PROGRESS_STEPS.indexOf(step) + 1
  const counter =
    step === "welcome"
      ? `${PROGRESS_STEPS.length} steps`
      : step === "done"
        ? "Set"
        : `${String(position).padStart(2, "0")} / ${PROGRESS_STEPS.length}`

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
    saveState,
    saveError,
    commit,
    wearableNotice,
  }

  const panes: WizardStep[] =
    transition.prev && transition.prev !== step ? [transition.prev, step] : [step]
  const actionHidden = !action || action.hidden

  return (
    <div
      className="ob-root"
      role="dialog"
      aria-modal="true"
      aria-label="Set up your plan"
      data-closing={closing ? "" : undefined}
      style={{ "--ob-area": area.color } as CSSProperties}
    >
      <div className="page-bg" aria-hidden />

      {/* Same inset and card as the hub, so setup reads as the hub being set up. */}
      <div className="relative z-10 flex h-full w-full max-w-[32rem] flex-col pt-[max(0.45rem,env(safe-area-inset-top,0px))] ps-[max(0.5rem,env(safe-area-inset-left,0px))] pe-[max(0.5rem,env(safe-area-inset-right,0px))] sm:p-3">
        <div
          className={cn(
            glassPanelClass,
            "ob-card flex min-h-0 flex-1 flex-col !overflow-clip !rounded-[1.35rem] border border-white/[0.09] px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] max-sm:!rounded-b-[2.65rem] sm:p-4",
          )}
        >
          <HubCardBackdrop />

          <div className="relative z-20 mb-2 shrink-0 border-b border-white/[0.07] pb-2 sm:pb-2.5">
            <div className="flex min-w-0 items-center gap-2 px-0.5">
              <p className="font-kelly-slab min-w-0 shrink-0 text-lg font-semibold leading-none tracking-[-0.03em] max-[429px]:text-base sm:text-xl">
                <span className="text-gradient-glass title-underline-accent block truncate">THEGRID</span>
              </p>
              <div className="flex min-w-0 flex-1 items-center justify-end">
                {dismissible ? (
                  <button
                    type="button"
                    onClick={dismiss}
                    aria-label={mode === "redo" ? "Close without saving" : "Not now"}
                    className="ui-press inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-semibold text-muted-foreground hover:border-white/20 hover:bg-white/[0.07] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
                  >
                    {mode === "redo" ? "Close" : "Not now"}
                    <X className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </div>
              {user ? <UserProfileAvatar user={user} size="sm" /> : null}
            </div>
          </div>

          {/* The hub's rail: back chevron, status dot and where you are. */}
          <div className="relative z-20 mb-1.5 flex h-7 shrink-0 items-center gap-2 px-0.5">
            <button
              type="button"
              onClick={back}
              aria-label="Back"
              disabled={!canGoBack}
              className="group relative flex h-7 min-w-0 items-center gap-2 text-left before:absolute before:-inset-x-1 before:-inset-y-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/25 disabled:cursor-default"
            >
              <ChevronLeft
                className={cn(
                  "h-3.5 shrink-0 text-muted-foreground/55 transition-[width,opacity,color] duration-300 group-hover:text-foreground/80",
                  canGoBack ? "w-3.5 opacity-100" : "w-0 opacity-0",
                )}
                aria-hidden
              />
              <span className="ob-dot" aria-hidden />
              <span key={area.chapter} className="ob-tick type-hud-title min-w-0 truncate text-foreground/85">
                {area.chapter}
              </span>
            </button>
            <span key={counter} className="ob-tick type-hud-label ml-auto shrink-0 tabular-nums" aria-hidden>
              {counter}
            </span>
          </div>

          <div
            className="ob-progress relative z-20 mb-1 shrink-0 px-0.5"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={PROGRESS_STEPS.length}
            aria-valuenow={position}
            aria-valuetext={
              step === "welcome"
                ? "Not started"
                : step === "done"
                  ? "Finished"
                  : `Step ${position} of ${PROGRESS_STEPS.length}: ${area.chapter}`
            }
          >
            {PROGRESS_STEPS.map((item, index) => (
              <span
                key={item}
                data-on={index < position ? "" : undefined}
                data-current={index === position - 1 && step !== "done" ? "" : undefined}
                style={{ "--seg": STEP_AREA[item].color } as CSSProperties}
              >
                <i />
              </span>
            ))}
          </div>

          <WizardProvider value={context}>
            <div ref={stageRef} className="relative z-10 min-h-0 flex-1">
              {panes.map((pane) => {
                const View = STEP_VIEWS[pane]
                const active = pane === step
                return (
                  <div
                    key={pane}
                    className="ob-pane"
                    data-phase={active ? "in" : "out"}
                    inert={!active}
                    // Each pane holds its own step's colour, so a leaving step fades out
                    // in the colour it had while the rail glides to the next one.
                    style={
                      { "--ob-dir": transition.dir, "--ob-area": STEP_AREA[pane].color } as CSSProperties
                    }
                  >
                    <View />
                  </div>
                )
              })}
            </div>
          </WizardProvider>

          <div
            className={cn(
              "relative z-10 shrink-0 px-0.5 pt-1.5 transition-opacity duration-300",
              actionHidden && "pointer-events-none opacity-0",
            )}
          >
            <button
              type="button"
              className="ob-cta"
              data-ready={!actionHidden && complete ? "" : undefined}
              disabled={actionHidden || !complete}
              onClick={action?.onClick}
            >
              <span key={action?.label ?? step} className="ob-tick">
                {action?.label ?? "Continue"}
              </span>
              {step !== "done" ? <ArrowRight className="size-4" aria-hidden /> : null}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
