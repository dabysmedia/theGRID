"use client"

import type { CSSProperties } from "react"
import { BicepsFlexed, Check, HeartPulse, Weight, type LucideIcon } from "lucide-react"
import {
  TRAINING_DAYS_MAX,
  TRAINING_DAYS_MIN,
  TRAINING_GOALS,
  TRAINING_GOAL_DEFINITIONS,
  rankSplits,
  recommendSplit,
  resolveStyleForGoal,
  sampleSessions,
  sampleWeek,
  splitReason,
  trainingWeekdays,
  type TrainingGoal,
} from "@/lib/onboarding/training"
import { selectedSplit } from "@/lib/onboarding/wizard"
import { TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, type TrainingStyle } from "@/lib/workouts/training-style"
import { cn } from "@/lib/utils"
import {
  CardHeading,
  ChoiceCard,
  Chip,
  SessionTiles,
  StepHeading,
  describeWeek,
  rise,
  useWizard,
} from "@/components/onboarding/parts"
import { hapticSelect } from "@/components/onboarding/haptics"

/* ─── training goal ──────────────────────────────────────── */

const GOAL_ICONS: Record<TrainingGoal, LucideIcon> = {
  hypertrophy: BicepsFlexed,
  strength: Weight,
  health: HeartPulse,
}

/** What the workout coach will ask for on a style, as three readings. */
function prescriptionOf(style: TrainingStyle): { label: string; value: string }[] {
  const definition = TRAINING_STYLE_DEFINITIONS[style]
  const rules = definition.progressionOverrides
  // Science-Based has no overrides: it runs the coach's defaults and adds sets itself.
  const repMin = rules?.repMin ?? 8
  const repMax = rules?.repMax ?? 12
  return [
    { label: "Sets", value: definition.workingSetTarget != null ? String(definition.workingSetTarget) : "Auto" },
    { label: "Reps", value: repMin === repMax ? String(repMin) : `${repMin}–${repMax}` },
    { label: "RIR", value: String(rules?.targetRir ?? 2) },
  ]
}

export function TrainingGoalStep() {
  const { draft, update, prefill } = useWizard()
  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="training-goal" title="What are you training for?">
        This sets how the workout coach programs every set: the reps it asks for, how many sets,
        and how close to failure you go.
      </StepHeading>
      <div role="radiogroup" aria-label="Training goal" className="space-y-2">
        {TRAINING_GOALS.map((goal, index) => {
          const definition = TRAINING_GOAL_DEFINITIONS[goal]
          // A profile already on a style that serves this goal keeps it.
          const style = resolveStyleForGoal(goal, prefill.trainingStyle)
          const keepsStyle = style !== definition.style
          const selected = draft.trainingGoal === goal
          return (
            <ChoiceCard
              key={goal}
              index={2 + index}
              selected={selected}
              // A new goal can change the best split, so the split follows it again.
              onSelect={() => update({ trainingGoal: goal, split: null })}
              icon={GOAL_ICONS[goal]}
              title={definition.label}
              description={definition.description}
              badge={
                <Chip tone={selected ? "area" : "quiet"}>
                  {keepsStyle ? TRAINING_STYLE_DEFINITIONS[style].shortLabel : definition.prescription}
                </Chip>
              }
              detail={
                    <span className="mt-2.5 block border-t border-white/[0.07] pt-2.5">
                      <span className="type-hud-micro block">
                        {keepsStyle
                          ? `Keeps your ${TRAINING_STYLE_DEFINITIONS[style].label} style`
                          : `Coach set to ${TRAINING_STYLE_DEFINITIONS[style].label}`}
                      </span>
                      <span className="mt-2 grid grid-cols-3 gap-1.5">
                        {prescriptionOf(style).map((reading) => (
                          <span
                            key={reading.label}
                            className="min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2"
                          >
                            <span className="type-hud-micro block truncate">{reading.label}</span>
                            <span className="mt-0.5 block text-base font-bold leading-tight tabular-nums text-foreground">
                              {reading.value}
                            </span>
                          </span>
                        ))}
                      </span>
                    </span>
              }
            />
          )
        })}
      </div>
    </div>
  )
}

/* ─── frequency ──────────────────────────────────────────── */

const FREQUENCY_NOTE: Record<number, string> = {
  2: "Two solid sessions is enough to keep building. Rest days sit between them.",
  3: "The classic. Every other day, with the weekend free.",
  4: "Two on, one off, two on. Room to recover without long gaps.",
  5: "A serious week. Two rest days keep it sustainable.",
  6: "Six days a week. Sleep and food have to keep up with this.",
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"]

export function FrequencyStep() {
  const { draft, update, prefill } = useWizard()
  const days = draft.trainingDays
  const trainOn = new Set(trainingWeekdays(days))
  const options = Array.from(
    { length: TRAINING_DAYS_MAX - TRAINING_DAYS_MIN + 1 },
    (_, index) => TRAINING_DAYS_MIN + index,
  )
  const onRotation = prefill.workCycleEnabled
  const period = onRotation ? "rotation" : "week"
  // A rotation has no weekdays: it shows its sessions in order instead.
  const slots = onRotation
    ? Array.from({ length: TRAINING_DAYS_MAX }, (_, index) => ({ label: `S${index + 1}`, on: index < days }))
    : WEEKDAY_LETTERS.map((label, index) => ({ label, on: trainOn.has(index) }))

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="frequency" title={`How many days a ${period} can you train?`}>
        Pick what you can keep up in a normal {period}, not your best one. This becomes your
        workout goal.
      </StepHeading>

      <section className="ob-rise" style={rise(2)}>
        <p className="type-hud-micro mb-2 px-0.5">Days a {period}</p>
        <div
          role="radiogroup"
          aria-label={`Training days per ${period}`}
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        >
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={days === option}
              aria-label={`${option} days`}
              onClick={() => {
                if (days !== option) hapticSelect()
                update({ trainingDays: option, split: null })
              }}
              className="ob-pick mx-auto grid aspect-square w-full max-w-12 place-items-center text-base font-semibold tabular-nums"
            >
              {option}
            </button>
          ))}
        </div>
      </section>

      {/* The hub's training instrument, showing the week this sets. */}
      <section className="ob-hero-card ob-rise mt-4 p-3.5" style={rise(3)} aria-live="polite">
        <CardHeading title={onRotation ? "Each rotation" : "A normal week"}>
          <span key={days} className="ob-tick font-semibold text-foreground">
            {days}
          </span>{" "}
          sessions
        </CardHeading>

        <ol
          className="mt-3 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
          aria-hidden
        >
          {slots.map((slot, index) => (
            <li key={index} className="flex min-w-0 flex-col items-center gap-1">
              <span
                data-on={slot.on ? "" : undefined}
                className={cn(
                  "ob-mark grid aspect-square w-full max-w-9 place-items-center rounded-full border text-[11px] font-bold",
                  slot.on ? "border-transparent text-black" : "border-white/10 text-muted-foreground/40",
                )}
                style={
                  {
                    "--i": index,
                    background: slot.on
                      ? "linear-gradient(160deg, color-mix(in srgb, var(--ob-area) 62%, white), var(--ob-area))"
                      : undefined,
                    boxShadow: slot.on
                      ? "0 0 12px color-mix(in srgb, var(--ob-area) 38%, transparent)"
                      : undefined,
                  } as CSSProperties
                }
              >
                {slot.on ? <Check className="size-3.5" strokeWidth={3} /> : "·"}
              </span>
              <span
                className={cn(
                  "truncate text-[10px]",
                  slot.on ? "font-semibold text-foreground" : "text-muted-foreground/65",
                )}
              >
                {slot.label}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-3 flex gap-1" aria-hidden>
          {Array.from({ length: TRAINING_DAYS_MAX }, (_, index) => (
            <span key={index} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <span
                className="block h-full origin-left rounded-full transition-transform duration-500 ease-[var(--motion-ease)]"
                style={{
                  background: "var(--ob-area)",
                  transform: index < days ? "scaleX(1)" : "scaleX(0)",
                  transitionDelay: `${index * 40}ms`,
                }}
              />
            </span>
          ))}
        </div>

        <p className="mt-2.5 min-h-8 text-xs leading-relaxed text-muted-foreground">
          {onRotation
            ? "Counted across your work rotation, so shift days do not break the streak."
            : FREQUENCY_NOTE[days]}
        </p>
      </section>
    </div>
  )
}

/* ─── split ──────────────────────────────────────────────── */

export function SplitStep() {
  const { draft, update, prefill } = useWizard()
  const goal = draft.trainingGoal ?? "hypertrophy"
  const days = draft.trainingDays
  const recommended = recommendSplit(days, goal)
  const chosen = selectedSplit(draft)
  const period = prefill.workCycleEnabled ? "rotation" : "week"
  const options = rankSplits(days, goal, period)

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="split" title={`${TRAINING_SPLIT_DEFINITIONS[recommended].label} fits ${days} days best`}>
        {splitReason(recommended, days, period)}
      </StepHeading>

      <div role="radiogroup" aria-label="Training split" className="space-y-2">
        {options.map((option, index) => {
          const definition = TRAINING_SPLIT_DEFINITIONS[option.split]
          // A work rotation has no fixed weekdays, so it shows its sessions in order instead.
          const onRotation = period === "rotation"
          const week = onRotation ? sampleSessions(option.split, days) : sampleWeek(option.split, days)
          const isRecommended = option.fit === "recommended"
          return (
            <div key={option.split}>
              {index === 1 ? (
                <p className="ob-rise type-hud-micro mb-2 mt-4 px-0.5" style={rise(3)}>
                  Or choose your own
                </p>
              ) : null}
              <ChoiceCard
                index={2 + index + (index > 0 ? 1 : 0)}
                selected={chosen === option.split}
                onSelect={() => update({ split: option.split === recommended ? null : option.split })}
                title={definition.label}
                description={
                  <>
                    {option.note}
                    <span className="sr-only">
                      .{" "}
                      {onRotation
                        ? `Sessions in order: ${week.map((day) => day.focus).join(", ")}`
                        : `Sample week: ${describeWeek(week)}`}
                      .
                    </span>
                  </>
                }
                badge={
                  isRecommended ? (
                    <Chip>Recommended</Chip>
                  ) : option.fit === "stretch" ? (
                    <Chip tone="warn">Tough at {days} days</Chip>
                  ) : prefill.returning && prefill.trainingSplit === option.split ? (
                    <Chip tone="quiet">Current</Chip>
                  ) : null
                }
                footer={<SessionTiles week={week} compact={!isRecommended} />}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
