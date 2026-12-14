"use client"

import { ChevronRight, Dumbbell, Flame, Watch } from "lucide-react"
import { PACE_LABELS } from "@/lib/onboarding/nutrition"
import { TRAINING_GOAL_DEFINITIONS, resolveStyleForGoal } from "@/lib/onboarding/training"
import { selectedSplit, type WizardStep } from "@/lib/onboarding/wizard"
import { TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS } from "@/lib/workouts/training-style"
import { AREA_COLOR, STEP_AREA } from "@/components/onboarding/areas"
import { HoldToCommit } from "@/components/onboarding/HoldToCommit"
import {
  CardHeading,
  InstrumentRing,
  StepHeading,
  rise,
  useWizard,
} from "@/components/onboarding/parts"

const PHASE_LABEL = { cut: "Cut", maintain: "Maintain", bulk: "Bulk" } as const

/* ─── commit ─────────────────────────────────────────────── */

export function CommitStep() {
  const { draft, plan, prefill, goTo, commit, saveState, saveError } = useWizard()
  const firstName = prefill.name.trim().split(/\s+/)[0] || ""
  const busy = saveState === "saving"
  const done = saveState === "saved"

  if (!plan || !draft.mode || !draft.trainingGoal) {
    return (
      <div className="px-1 pb-6 pt-3">
        <StepHeading step="commit" title="A few answers are missing">
          Go back and finish the earlier steps before committing to the plan.
        </StepHeading>
      </div>
    )
  }

  const goal = TRAINING_GOAL_DEFINITIONS[draft.trainingGoal]
  const style = TRAINING_STYLE_DEFINITIONS[resolveStyleForGoal(draft.trainingGoal, prefill.trainingStyle)]
  const split = TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)]
  const { targets } = plan
  const period = prefill.workCycleEnabled ? "rotation" : "week"

  const rows: { label: string; value: string; detail?: string; step: WizardStep }[] = [
    {
      label: "Phase",
      value: PHASE_LABEL[draft.mode],
      detail: draft.mode === "maintain" ? undefined : `${PACE_LABELS[draft.pace]} pace`,
      step: "phase",
    },
    {
      label: "Daily target",
      value: `${targets.calories.toLocaleString("en-US")} cal`,
      detail: `${targets.protein} P · ${targets.fat} F · ${targets.carbs} C`,
      step: "plan",
    },
    { label: "Training", value: goal.label, detail: style.shortLabel, step: "training-goal" },
    {
      label: "Schedule",
      value: `${draft.trainingDays} days a ${period}`,
      detail: split.label,
      step: "frequency",
    },
  ]

  return (
    <div className="flex min-h-full flex-col px-1 pb-4 pt-3">
      <StepHeading step="commit" title="Lock it in">
        This is the plan you built. Hold your finger on the print to make it a deal with
        yourself{firstName ? `, ${firstName}` : ""}.
      </StepHeading>

      <section className="ob-area-card ob-rise" style={rise(2)} aria-label="Your plan">
        <div className="px-3.5 pt-3">
          <CardHeading title="Your plan">Tap a line to change it</CardHeading>
        </div>
        <ul className="mt-1.5 divide-y divide-white/[0.06]">
          {rows.map((row) => (
            <li key={row.label}>
              <button
                type="button"
                disabled={busy || done}
                onClick={() => goTo(row.step)}
                aria-label={`${row.label}: ${row.value}${row.detail ? `, ${row.detail}` : ""}. Change`}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors duration-200 hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/40 disabled:pointer-events-none"
              >
                {/* Each line carries the colour of the area it belongs to. */}
                <span
                  aria-hidden
                  className="size-1.5 shrink-0 rounded-full"
                  style={{
                    background: STEP_AREA[row.step].color,
                    boxShadow: `0 0 8px ${STEP_AREA[row.step].color}99`,
                  }}
                />
                <span className="type-hud-micro w-[5.25rem] shrink-0">{row.label}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold leading-tight text-foreground">
                    {row.value}
                  </span>
                  {row.detail ? (
                    <span className="mt-0.5 block truncate text-[11px] tabular-nums text-muted-foreground">
                      {row.detail}
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/45" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-1 flex-col items-center justify-center pt-6">
        <div className="ob-pop" style={rise(4)}>
          <HoldToCommit onCommit={commit} busy={busy} done={done} />
        </div>
        <p className="ob-rise type-hud-title mt-4 text-center" style={rise(5)} aria-live="polite">
          {done ? "Locked in" : busy ? "Saving your plan" : "Hold to lock in"}
        </p>
        {saveState === "error" ? (
          <p role="alert" className="mt-2 max-w-xs text-center text-xs text-destructive">
            {saveError || "Could not save your plan."} Hold again to retry.
          </p>
        ) : null}
        {/* The gesture is never the only way through. */}
        <button type="button" className="sr-only" disabled={busy || done} onClick={commit}>
          Commit to this plan
        </button>
      </div>
    </div>
  )
}

/* ─── done ───────────────────────────────────────────────── */

export function DoneStep() {
  const { prefill, plan, mode, draft } = useWizard()
  const firstName = prefill.name.trim().split(/\s+/)[0] || ""
  const { googleHealth, garmin, others } = prefill.wearables
  const source = googleHealth.connected
    ? "Google Health"
    : garmin.connected
      ? "Garmin"
      : (others[0] ?? null)
  const period = prefill.workCycleEnabled ? "rotation" : "week"
  const split = TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)]
  const style = draft.trainingGoal
    ? TRAINING_STYLE_DEFINITIONS[resolveStyleForGoal(draft.trainingGoal, prefill.trainingStyle)]
    : null

  return (
    <div className="flex min-h-full flex-col justify-center px-1 py-8">
      <p className="ob-rise type-hud-micro" style={rise(0)}>
        {mode === "redo" ? "Plan updated" : "Your grid is live"}
      </p>
      <h2
        tabIndex={-1}
        data-step-title
        className="ob-rise mt-2 text-balance font-kelly-slab text-[1.75rem] leading-[1.1] text-foreground outline-none"
        style={rise(1)}
      >
        {mode === "redo" ? "Plan updated." : firstName ? `You are in, ${firstName}.` : "You are in."}
      </h2>
      <p
        className="ob-rise mt-3 max-w-[24rem] text-pretty text-[13px] leading-relaxed text-muted-foreground"
        style={rise(2)}
      >
        These targets now drive your rings, your food log and the workout coach.
      </p>

      {/* The same three instruments the welcome showed dark, now lit. */}
      <section className="ob-hero-card ob-rise mt-6 px-2 pb-4 pt-3.5" style={rise(3)} aria-label="What was set">
        <div className="px-1.5">
          <CardHeading title="Now set">3 instruments</CardHeading>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-1">
          <InstrumentRing
            index={0}
            icon={Watch}
            color={AREA_COLOR.move}
            fraction={source ? 1 : 0}
            value={source ? "Live" : "Off"}
            label="Sync"
            caption={source ? `/ ${source}` : "/ by hand"}
          />
          <InstrumentRing
            index={1}
            icon={Flame}
            color={AREA_COLOR.food}
            fraction={plan ? 1 : 0}
            value={plan ? plan.targets.calories.toLocaleString("en-US") : "—"}
            label="Fuel"
            caption="/ cal a day"
          />
          <InstrumentRing
            index={2}
            icon={Dumbbell}
            color={AREA_COLOR.accent}
            fraction={1}
            value={`${draft.trainingDays}×`}
            label="Train"
            caption={`/ a ${period}`}
          />
        </div>

        {plan ? (
          <dl className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06] px-1.5">
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="type-hud-micro">Macros</dt>
              <dd className="text-xs tabular-nums text-muted-foreground">
                <span className="font-semibold text-foreground">{plan.targets.protein}</span>{" "}
                <span className="font-bold text-[#38bdf8]">P</span>
                {" · "}
                <span className="font-semibold text-foreground">{plan.targets.fat}</span>{" "}
                <span className="font-bold text-[#fbbf24]">F</span>
                {" · "}
                <span className="font-semibold text-foreground">{plan.targets.carbs}</span>{" "}
                <span className="font-bold text-[#4ade80]">C</span>
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 pt-2">
              <dt className="type-hud-micro">Training</dt>
              <dd className="min-w-0 truncate text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{split.label}</span>
                {style ? ` · ${style.shortLabel}` : null}
              </dd>
            </div>
          </dl>
        ) : null}
      </section>
    </div>
  )
}
