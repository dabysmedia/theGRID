"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, HeartPulse, HelpCircle, TrendingUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Disclosure } from "@/components/ui/disclosure"
import { Segmented } from "@/components/ui/segmented"
import {
  surfaceCardClass,
  surfaceCardInteractiveClass,
  surfaceCardSelectedClass,
} from "@/components/ui/styles"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { apiFetch } from "@/lib/api-fetch"
import { cn } from "@/lib/utils"
import {
  COACH_STATUS_LABELS,
  REASON_CODE_LABELS,
  calculateNextSetRecommendation,
  compareCompletedSets,
  describeEffortTarget,
  formatCoachDetail,
  getComparableExerciseHistory,
  normalizeExerciseKey,
  type CoachRecommendation,
  type CoachStatus,
  type PoExercise,
  type PoSession,
  type PoSet,
} from "@/lib/workouts/progressive-overload"
import {
  loadProgressionPrefs,
  saveExerciseOverride,
  saveProgressionPrefs,
  type ProgressionPrefs,
} from "@/lib/workouts/progression-settings"
import {
  progressionOverridesForStyle,
  TRAINING_STYLE_DEFINITIONS,
  type TrainingStyle,
} from "@/lib/workouts/training-style"

export interface SetEffortPatch {
  rir?: number | null
  rirSkipped?: boolean
  techniqueFlag?: boolean
  painFlag?: boolean
}

const STATUS_BADGE_CLASSES: Record<CoachStatus, string> = {
  calibration: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  push: "border-primary/40 bg-primary/12 text-primary",
  hold: "border-white/10 bg-white/[0.05] text-muted-foreground",
  "back-off": "border-rose-500/40 bg-rose-500/10 text-rose-400",
  "on-track": "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  "new-best": "border-primary/50 bg-primary/15 text-primary",
}

const REP_RANGE_PRESETS: Array<{ repMin: number; repMax: number; label: string }> = [
  { repMin: 6, repMax: 10, label: "6–10" },
  { repMin: 8, repMax: 12, label: "8–12" },
  { repMin: 10, repMax: 15, label: "10–15" },
]

const MODE_CONTEXT: Record<TrainingStyle, string> = {
  science_based: "Science-Based balances load, reps, and effort across an adaptive number of sets.",
  classic: "Classic favors heavier, near-failure work with two working sets per exercise.",
  strength: "Strength 5×5 keeps the reps at five and moves the weight up once all five sets land.",
  general: "General fitness keeps three easier sets per exercise, well short of failure.",
}

const EFFORT_CHOICES = [
  { rir: 0, label: "Failure", hint: "No reps left" },
  { rir: 1, label: "RPE 9", hint: "1 rep left" },
  { rir: 2, label: "RPE 8", hint: "2 reps left" },
  { rir: 3, label: "RPE 7", hint: "3 reps left" },
] as const

/** Fire-and-forget audit event; recommendations must never block logging. */
function postRecommendationEvent(
  rec: CoachRecommendation,
  sessionId: string,
  exerciseName: string,
  status: "shown" | "applied" | "dismissed",
) {
  void apiFetch("/api/progression-recommendations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId,
      targetExerciseKey: normalizeExerciseKey(exerciseName),
      sourceExerciseKey: rec.sourceExerciseKey,
      sourceSessionIds: rec.sourceSessionIds,
      recommendationType: rec.kind,
      suggestedLoadLb: rec.loadLb,
      suggestedRepMin: rec.repMin,
      suggestedRepMax: rec.repMax,
      targetRir: rec.targetRir,
      optionalSetCount: rec.action === "optional_set" ? 1 : 0,
      confidence: rec.confidence,
      reasonCodes: rec.reasonCodes,
      explanation: rec.explanation.join(" "),
      status,
    }),
  }).catch(() => {})
}

export function ProgressiveOverloadCoach({
  exercise,
  sessions,
  sessionId,
  trainingStyle,
  setCount = exercise.sets.length,
  className,
  inlineEffort = false,
  onApplyToNextSet,
  onAddOptionalSet,
  onSetEffort,
}: {
  exercise: PoExercise
  sessions: PoSession[]
  sessionId: string
  trainingStyle: TrainingStyle
  setCount?: number
  className?: string
  /** The host rates effort inside the set row, so never interrupt with the dialog. */
  inlineEffort?: boolean
  onApplyToNextSet: (weight: number | null, reps: number | null, onlyEmpty?: boolean) => void
  onAddOptionalSet: (weight: number | null, reps: number | null) => void
  onSetEffort: (setId: string, patch: SetEffortPatch) => void
}) {
  /* Rendered client-side only (inside the active workout overlay), so reading
     localStorage in the lazy initializer cannot cause a hydration mismatch.
     The caller keys this component by exercise id, so per-movement state
     (flags, dismissal) resets naturally between movements. */
  const [prefs, setPrefs] = useState<ProgressionPrefs>(() => loadProgressionPrefs())
  const [whyOpen, setWhyOpen] = useState(false)
  const [effortFlags, setEffortFlags] = useState<{ technique: boolean; pain: boolean }>({
    technique: false,
    pain: false,
  })
  const shownKeyRef = useRef<string | null>(null)
  const autoAppliedKeyRef = useRef<string | null>(null)

  const overrides = prefs.exercises[normalizeExerciseKey(exercise.name)]
  const effectiveOverrides = useMemo(
    () => progressionOverridesForStyle(trainingStyle, overrides),
    [trainingStyle, overrides],
  )
  const disabled = !prefs.coachEnabled || overrides?.disabled === true

  const rec = useMemo(
    () =>
      calculateNextSetRecommendation({
        exercise,
        sessions,
        overrides: effectiveOverrides,
        excludeSessionId: sessionId,
      }),
    [exercise, sessions, effectiveOverrides, sessionId],
  )

  /** Most recently completed hard set still awaiting an effort rating. */
  const pendingEffortSet = useMemo<PoSet | null>(() => {
    if (inlineEffort) return null
    const candidates = exercise.sets.filter(
      (s) =>
        s.completed &&
        (s.type === "working" || s.type === "failure") &&
        typeof s.rir !== "number" &&
        !s.rirSkipped,
    )
    return candidates.length > 0 ? candidates[candidates.length - 1] : null
  }, [exercise.sets, inlineEffort])

  /* Auto-plug suggested weight/reps into the next open set — no Accept tap.
     Only live (post-set) recommendations do this: the session planner already
     wrote per-set targets before the first set, and re-applying the movement-
     level target here would flatten them back to one number. */
  useEffect(() => {
    if (disabled || pendingEffortSet != null) return
    if (rec.kind !== "next-set") return
    const apply = rec.apply
    if (!apply || apply.addSet) return
    if (apply.weight == null && apply.reps == null) return
    const key = `${sessionId}:${exercise.id}:${apply.weight ?? "x"}:${apply.reps ?? "x"}:${rec.action}`
    if (autoAppliedKeyRef.current === key) return
    autoAppliedKeyRef.current = key
    onApplyToNextSet(apply.weight, apply.reps, true)
    postRecommendationEvent(rec, sessionId, exercise.name, "applied")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply once per recommendation fingerprint
  }, [disabled, pendingEffortSet, rec.kind, rec.action, rec.apply?.weight, rec.apply?.reps, sessionId, exercise.id])

  /* Audit "shown" once per movement per session (after data settles). */
  useEffect(() => {
    if (disabled || pendingEffortSet != null) return
    const key = `${sessionId}:${exercise.id}`
    if (shownKeyRef.current === key) return
    shownKeyRef.current = key
    postRecommendationEvent(rec, sessionId, exercise.name, "shown")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- audit once per movement
  }, [disabled, pendingEffortSet, sessionId, exercise.id])

  const scale = prefs.effortScale

  const recordEffort = (rir: (typeof EFFORT_CHOICES)[number]["rir"]) => {
    if (pendingEffortSet == null) return
    onSetEffort(pendingEffortSet.id, {
      rir,
      rirSkipped: false,
      techniqueFlag: effortFlags.technique || undefined,
      painFlag: effortFlags.pain || undefined,
    })
    setEffortFlags({ technique: false, pain: false })
  }

  const effortDialog = pendingEffortSet ? (
    <EffortRatingDialog
      set={pendingEffortSet}
      targetRir={rec.targetRir}
      trainingStyle={trainingStyle}
      flags={effortFlags}
      onFlagsChange={setEffortFlags}
      onRecord={recordEffort}
    />
  ) : null

  /* Effort is useful training data even when recommendation cards are hidden. */
  if (disabled) return effortDialog

  /* ── Flat recommendation strip (no nested card) ───────────────── */
  const apply = rec.apply
  const contextLine = rec.basedOn || rec.sourceLabel || rec.goal
  const setComparisons = compareCompletedSets({
    exercise,
    sessions,
    excludeSessionId: sessionId,
  })

  return (
    <>
      <section
        aria-label="Progressive overload coach"
        className={cn(
          "relative mt-2 space-y-2 overflow-hidden rounded-2xl border border-white/[0.075] bg-gradient-to-br from-primary/[0.07] via-white/[0.025] to-transparent p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]",
          className,
        )}
      >
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/35 to-transparent" aria-hidden />
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <TrendingUp className="size-3.5 shrink-0 text-primary/80" aria-hidden />
            <h4 className="truncate text-xs font-semibold text-foreground">
              {trainingStyle === "classic" ? "Classic overload" : "Progress & next step"}
            </h4>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                STATUS_BADGE_CLASSES[rec.status],
              )}
            >
              {COACH_STATUS_LABELS[rec.status]}
            </span>
          </div>
          <div className="flex shrink-0 items-center">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setWhyOpen(true)}
              className="text-muted-foreground"
              aria-label="Why this recommendation?"
            >
              <HelpCircle aria-hidden />
            </Button>
          </div>
        </div>

        {setComparisons.length > 0 ? (
          <div aria-label="Progress by set">
            <p className="mb-1 text-[11px] text-muted-foreground">
              Compared with the same set last time
            </p>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {setComparisons.map((comparison) => (
                <div
                  key={comparison.setNumber}
                  className={cn(
                    "min-w-fit rounded-lg border px-2 py-1.5 text-[11px] font-semibold tabular-nums",
                    comparison.outcome === "progressed"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                      : comparison.outcome === "adjust"
                        ? "border-amber-500/35 bg-amber-500/10 text-amber-400"
                        : "border-white/10 bg-white/[0.025] text-muted-foreground",
                  )}
                >
                  Set {comparison.setNumber}: {comparison.label}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <p className="text-xs font-semibold text-primary">
          {rec.kind === "next-set" ? "Do this next" : "Start here today"}
        </p>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "font-heading font-bold leading-none text-foreground",
                setCount <= 3 ? "text-2xl" : "text-xl",
              )}
            >
              {rec.headline}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {formatCoachDetail(rec, scale)}
            </p>
          </div>
          {rec.delta ? (
            <span className="mb-0.5 shrink-0 rounded-lg border border-primary/15 bg-primary/10 px-2.5 py-1 text-xs font-bold tabular-nums text-primary">
              {rec.delta}
            </span>
          ) : null}
        </div>

        {contextLine ? (
          <p className="text-[11px] leading-snug text-muted-foreground">
            <span className="font-semibold text-foreground/85">Why: </span>
            {contextLine}
          </p>
        ) : null}

        {apply?.addSet ? (
          <Button
            type="button"
            variant="glass"
            size="sm"
            className="h-10 w-full text-xs font-semibold"
            onClick={() => {
              onAddOptionalSet(apply.weight, apply.reps)
              postRecommendationEvent(rec, sessionId, exercise.name, "applied")
            }}
          >
            {apply.label}
          </Button>
        ) : apply ? (
          <p className="rounded-lg border border-primary/20 bg-primary/[0.07] px-2.5 py-1.5 text-[11px] font-medium text-primary">
            Ready to log: this target is already filled into your next set.
          </p>
        ) : null}
      </section>

      <CoachWhyDialog
        open={whyOpen}
        onOpenChange={setWhyOpen}
        rec={rec}
        exercise={exercise}
        sessions={sessions}
        sessionId={sessionId}
        trainingStyle={trainingStyle}
        prefs={prefs}
        onPrefsChange={setPrefs}
      />
      {effortDialog}
    </>
  )
}

function EffortRatingDialog({
  set,
  targetRir,
  trainingStyle,
  flags,
  onFlagsChange,
  onRecord,
}: {
  set: PoSet
  targetRir: number
  trainingStyle: TrainingStyle
  flags: { technique: boolean; pain: boolean }
  onFlagsChange: (flags: { technique: boolean; pain: boolean }) => void
  onRecord: (rir: (typeof EFFORT_CHOICES)[number]["rir"]) => void
}) {
  return (
    <Dialog open>
      <DialogContent
        priority="high"
        showCloseButton={false}
        className="glass-frost w-[calc(100vw-1rem)] max-w-sm gap-0 rounded-2xl p-0"
        aria-label={`Rate effort for set ${set.setNumber}`}
      >
        <div className="px-4 pb-3 pt-5 text-center">
          <p className="text-xs font-semibold text-primary">
            Set {set.setNumber} logged
          </p>
          <DialogTitle className="mt-1 text-xl">
            How hard was that set?
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            {trainingStyle === "classic"
              ? "RPE 9 is the usual target. Failure is optional—not required—and only while technique stays controlled."
              : "Pick the closest effort. RPE 7 means you had about 3 reps left; Failure means no reps left."}
          </DialogDescription>
        </div>

        <div className="grid grid-cols-2 gap-2 px-4">
          {EFFORT_CHOICES.map((choice) => {
            const selectedTarget = choice.rir === targetRir
            const classicPrimary = trainingStyle === "classic" && choice.rir === 1
            const classicSecondary = trainingStyle === "classic" && choice.rir === 0
            return (
              <button
                key={choice.rir}
                type="button"
                onClick={() => onRecord(choice.rir)}
                className={cn(
                  surfaceCardInteractiveClass,
                  "flex min-h-16 flex-col items-center justify-center px-2 font-bold tabular-nums touch-manipulation",
                  classicPrimary || (trainingStyle !== "classic" && selectedTarget)
                    ? cn(surfaceCardSelectedClass, "text-primary")
                    : classicSecondary
                      ? "border-primary/30 text-primary/85"
                      : "text-foreground",
                )}
              >
                <span className="text-lg leading-none">{choice.label}</span>
                <span className="mt-1 text-[11px] font-medium text-muted-foreground">
                  {classicPrimary || (trainingStyle !== "classic" && selectedTarget)
                    ? "Target effort"
                    : classicSecondary
                      ? "Optional target"
                      : choice.hint}
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex gap-2 px-4">
          <Button
            type="button"
            variant="outline"
            aria-pressed={flags.technique}
            onClick={() => onFlagsChange({ ...flags, technique: !flags.technique })}
            className={cn(
              "min-h-10 flex-1 text-xs font-semibold sm:h-10",
              flags.technique
                ? "border-amber-300/40 bg-amber-300/10 text-amber-200 hover:border-amber-300/50 hover:bg-amber-300/15 hover:text-amber-200"
                : "text-muted-foreground",
            )}
          >
            <AlertTriangle className="size-3.5" aria-hidden />
            Form slipped
          </Button>
          <Button
            type="button"
            variant="outline"
            aria-pressed={flags.pain}
            onClick={() => onFlagsChange({ ...flags, pain: !flags.pain })}
            className={cn(
              "min-h-10 flex-1 text-xs font-semibold sm:h-10",
              flags.pain
                ? "border-rose-300/40 bg-rose-300/10 text-rose-200 hover:border-rose-300/50 hover:bg-rose-300/15 hover:text-rose-200"
                : "text-muted-foreground",
            )}
          >
            <HeartPulse className="size-3.5" aria-hidden />
            Pain
          </Button>
        </div>

        <div className="h-4" aria-hidden />
      </DialogContent>
    </Dialog>
  )
}

function CoachWhyDialog({
  open,
  onOpenChange,
  rec,
  exercise,
  sessions,
  sessionId,
  prefs,
  trainingStyle,
  onPrefsChange,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  rec: CoachRecommendation
  exercise: PoExercise
  sessions: PoSession[]
  sessionId: string
  prefs: ProgressionPrefs
  trainingStyle: TrainingStyle
  onPrefsChange: (p: ProgressionPrefs) => void
}) {
  const key = normalizeExerciseKey(exercise.name)
  const override = prefs.exercises[key]

  const history = useMemo(() => {
    const name = rec.sourceExerciseKey || exercise.name
    /* Same movement → show only this machine's history. The exception is a
       machine transfer, whose whole point is the other machine's numbers. A
       similar-movement source is a different exercise, so it is never scoped. */
    const sameMovement =
      normalizeExerciseKey(name) === normalizeExerciseKey(exercise.name)
    const machineScoped =
      sameMovement && !rec.reasonCodes.includes("MACHINE_TRANSFER_ESTIMATE")
    return getComparableExerciseHistory(sessions, name, {
      excludeSessionId: sessionId,
      limit: 5,
      ...(machineScoped ? { machineId: exercise.machineId ?? null } : {}),
    })
  }, [
    sessions,
    exercise.name,
    exercise.machineId,
    rec.sourceExerciseKey,
    rec.reasonCodes,
    sessionId,
  ])

  const activeRepPreset = REP_RANGE_PRESETS.find(
    (p) =>
      (override?.repMin ?? rec.repMin) === p.repMin &&
      (override?.repMax ?? rec.repMax) === p.repMax,
  )

  const plainReasons = rec.reasonCodes
    .map((code) => REASON_CODE_LABELS[code])
    .filter((reason): reason is string => Boolean(reason))
    .slice(0, 2)
  const repTarget = rec.repMin === rec.repMax ? String(rec.repMin) : `${rec.repMin}–${rec.repMax}`
  const effortTarget =
    rec.targetRir === 0
      ? `Aim for ${repTarget} controlled reps. Going to failure is your call.`
      : `Aim for ${repTarget} reps a set. ${describeEffortTarget(rec.targetRir, prefs.effortScale)}.`
  const modeContext = MODE_CONTEXT[trainingStyle]
  const recommendationBasis =
    rec.basedOn?.replace(/^Based on:\s*/i, "") ??
    rec.sourceLabel ??
    "Nothing comparable logged yet, so this is just a starting point."

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton
        priority="high"
        className={cn(
          "glass-frost max-w-sm gap-0 p-0",
          "[&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3",
        )}
      >
        <div className="max-h-[80dvh] overflow-y-auto overscroll-contain">
          <div className="space-y-1 px-4 pb-3 pt-4 pr-12">
            <DialogHeader className="space-y-1 text-left">
              <DialogTitle>{COACH_STATUS_LABELS[rec.status]}: {rec.headline}</DialogTitle>
              <DialogDescription>
                {exercise.name} · {TRAINING_STYLE_DEFINITIONS[trainingStyle].label}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="space-y-2.5 px-4 pb-4">
            <dl className={cn(surfaceCardClass, "overflow-hidden")}>
              <div className="border-b border-white/10 px-3 py-2.5">
                <dt className="text-xs font-medium text-primary">Why</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-foreground/85">
                  {plainReasons.length > 0 ? plainReasons.join(". ") : rec.explanation[0] ?? "This best matches your current target."}
                </dd>
              </div>
              <div className="border-b border-white/10 px-3 py-2.5">
                <dt className="text-xs font-medium text-primary">Effort</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-foreground/85">{effortTarget}</dd>
              </div>
              <div className="px-3 py-2.5">
                <dt className="text-xs font-medium text-primary">Based on</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-foreground/85">{recommendationBasis}</dd>
              </div>
            </dl>

            <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">{modeContext}</p>

            {history.length > 0 ? (
              <div className={cn(surfaceCardClass, "px-3 py-1.5")}>
                <Disclosure
                  variant="inline"
                  title={
                    <>
                      Recent workout data{" "}
                      <span className="font-normal text-muted-foreground/60">({history.length})</span>
                    </>
                  }
                  contentClassName="-mx-3 pt-1"
                >
                <div className="divide-y divide-white/10 border-t border-white/10">
                  {history.map((exp) => (
                    <div
                      key={exp.sessionId}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] tabular-nums"
                    >
                      <span className="text-muted-foreground/70">{exp.dateKey}</span>
                      <span className="text-foreground/85">
                        {exp.sets
                          .slice(0, 4)
                          .map((s) => `${s.weight ?? "BW"}×${s.reps ?? 0}`)
                          .join(" · ")}
                        {exp.medianRir != null ? ` · ~${exp.medianRir} left` : ""}
                      </span>
                    </div>
                  ))}
                </div>
                </Disclosure>
              </div>
            ) : null}

            {/* Keep movement controls available without crowding the explanation. */}
            <div className={cn(surfaceCardClass, "px-3 py-1.5")}>
              <Disclosure
                variant="inline"
                title={
                  <>
                    <span className="block">Customize recommendation</span>
                    <span className="mt-0.5 block text-[11px] font-normal leading-snug text-muted-foreground/70">
                      Change this exercise’s rep range, effort target, or coach visibility.
                    </span>
                  </>
                }
                contentClassName="-mx-3"
              >
              <div className="space-y-2.5 border-t border-white/10 px-3 pb-1.5 pt-2.5">
              <p className="text-xs font-medium text-muted-foreground">
                Settings for this movement
              </p>
              <Segmented
                label="Rep range"
                variant="plain"
                className="flex-wrap"
                value={activeRepPreset?.label ?? ""}
                onChange={(label) => {
                  const preset = REP_RANGE_PRESETS.find((p) => p.label === label)
                  if (!preset) return
                  onPrefsChange(
                    saveExerciseOverride(exercise.name, {
                      repMin: preset.repMin,
                      repMax: preset.repMax,
                    }),
                  )
                }}
                options={REP_RANGE_PRESETS.map((p) => ({ value: p.label, label: `${p.label} reps` }))}
              />
              <Segmented
                label="Effort target"
                variant="plain"
                className="flex-wrap"
                value={String(override?.targetRir ?? rec.targetRir)}
                onChange={(rir) =>
                  onPrefsChange(saveExerciseOverride(exercise.name, { targetRir: Number(rir) }))
                }
                options={(trainingStyle === "classic" ? [0, 1, 2, 3] : [1, 2, 3]).map((rir) => ({
                  value: String(rir),
                  label: `${rir} RIR${rir === 0 ? " · failure" : ""}`,
                }))}
              />
              <Segmented
                label="Effort scale"
                stretch
                value={prefs.effortScale}
                onChange={(mode) => onPrefsChange(saveProgressionPrefs({ effortScale: mode }))}
                options={[
                  { value: "rir", label: "RIR" },
                  { value: "rpe", label: "RPE" },
                ]}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  onPrefsChange(
                    saveExerciseOverride(exercise.name, {
                      disabled: !(override?.disabled === true),
                    }),
                  )
                }
                className="w-full text-xs text-muted-foreground"
              >
                {override?.disabled ? "Re-enable coach for this movement" : "Hide coach for this movement"}
              </Button>
              </div>
              </Disclosure>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
