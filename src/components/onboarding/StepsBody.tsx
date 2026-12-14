"use client"

import { useState } from "react"
import { Scale, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react"
import { format, parseISO } from "date-fns"
import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { WEIGH_IN_MAX_LB, WEIGH_IN_MIN_LB, LB_PER_KG } from "@/lib/entry-limits"
import {
  ACTIVITY_LEVELS,
  ACTIVITY_LEVEL_DEFINITIONS,
  AGE_MAX_YEARS,
  AGE_MIN_YEARS,
  CM_PER_INCH,
  SEXES,
  formatHeight,
  suggestActivityLevel,
  type Sex,
} from "@/lib/onboarding/nutrition"
import { RulerPicker } from "@/components/onboarding/RulerPicker"
import {
  AreaSegmented,
  CardHeading,
  ChoiceCard,
  Chip,
  StepHeading,
  rise,
  useWizard,
} from "@/components/onboarding/parts"

/* ─── phase ──────────────────────────────────────────────── */

const PHASES: Record<
  CalorieGoalMode,
  { icon: LucideIcon; title: string; description: string; rule: string }
> = {
  cut: {
    icon: TrendingDown,
    title: "Cut",
    description: "Lose fat and keep the muscle you have.",
    rule: "Eating at or under your target counts as a hit.",
  },
  maintain: {
    icon: Scale,
    title: "Maintain",
    description: "Hold your weight and train well.",
    rule: "Landing within 5% of your target counts as a hit.",
  },
  bulk: {
    icon: TrendingUp,
    title: "Bulk",
    description: "Gain muscle on a controlled surplus.",
    rule: "Eating at or over your target counts as a hit.",
  },
}

/** Read order for the cards: down, level, up. */
const PHASE_ORDER: CalorieGoalMode[] = ["cut", "maintain", "bulk"]

export function PhaseStep() {
  const { draft, update, prefill } = useWizard()
  const current = prefill.calorieGoalMode
  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="phase" title="What phase are you in?">
        This decides which side of your calorie target counts as a good day. You can switch phases
        whenever your goal changes.
      </StepHeading>
      <div role="radiogroup" aria-label="Phase" className="space-y-2">
        {PHASE_ORDER.map((mode, index) => {
          const phase = PHASES[mode]
          return (
            <ChoiceCard
              key={mode}
              index={2 + index}
              selected={draft.mode === mode}
              // Changing phase changes the recommendation, so hand-edited numbers reset.
              onSelect={() => update({ mode, customTargets: null })}
              icon={phase.icon}
              title={phase.title}
              description={phase.description}
              badge={current === mode ? <Chip tone="quiet">Current</Chip> : null}
              detail={
                <span className="mt-2.5 block border-t border-white/[0.07] pt-2.5">
                  <span className="type-hud-micro block">How a day is scored</span>
                  <span className="ob-ink mt-1 block text-xs leading-snug">{phase.rule}</span>
                </span>
              }
            />
          )
        })}
      </div>
    </div>
  )
}

/* ─── weight ─────────────────────────────────────────────── */

function formatWeighInDate(ymd: string): string {
  try {
    return format(parseISO(ymd), "MMM d")
  } catch {
    return ymd
  }
}

export function WeightStep() {
  const { draft, update, prefill } = useWizard()
  const [typing, setTyping] = useState<string | null>(null)
  const kg = prefill.weightUnit === "kg"
  const unit = kg ? "kg" : "lbs"
  const min = kg ? Math.ceil(WEIGH_IN_MIN_LB / LB_PER_KG) : WEIGH_IN_MIN_LB
  const max = kg ? Math.floor(WEIGH_IN_MAX_LB / LB_PER_KG) : WEIGH_IN_MAX_LB
  const last = prefill.weight
  const changed = last != null && Math.abs(last.value - draft.weight) >= 0.05

  const setWeight = (weight: number) => update({ weight, customTargets: null })
  const commitTyped = () => {
    if (typing == null) return
    const parsed = Number.parseFloat(typing)
    if (Number.isFinite(parsed)) {
      setWeight(Math.round(Math.max(min, Math.min(max, parsed)) * 10) / 10)
    }
    setTyping(null)
  }

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="weight" title={last ? "Is this still your weight?" : "What do you weigh right now?"}>
        {last
          ? "This is your latest weigh-in. Confirm it, or slide to today's number and it will be logged."
          : "Your calorie and protein numbers start from this. A morning weight is the most reliable."}
      </StepHeading>

      <section className="ob-area-card ob-rise pt-3.5" style={rise(2)} aria-label="Weight">
        <div className="px-3.5">
          <CardHeading
            title={
              last
                ? changed
                  ? "New weigh-in · today"
                  : `Last weigh-in · ${formatWeighInDate(last.date)}`
                : "First weigh-in"
            }
          >
            {last && changed ? (
              <button
                type="button"
                onClick={() => setWeight(last.value)}
                className="ob-ink font-semibold underline-offset-4 hover:underline"
              >
                Back to {last.value.toFixed(1)}
              </button>
            ) : null}
          </CardHeading>

          <div className="mt-3 flex items-end justify-between gap-3">
            {typing == null ? (
              <button
                type="button"
                onClick={() => setTyping(draft.weight.toFixed(1))}
                aria-label={`${draft.weight.toFixed(1)} ${kg ? "kilograms" : "pounds"}. Tap to type a weight.`}
                className="rounded-lg text-left text-[3.25rem] font-extralight leading-none tracking-tight tabular-nums text-foreground/90 focus-visible:outline-2 focus-visible:outline-white/40"
              >
                {draft.weight.toFixed(1)}
              </button>
            ) : (
              <input
                autoFocus
                inputMode="decimal"
                aria-label={`Weight in ${kg ? "kilograms" : "pounds"}`}
                value={typing}
                onChange={(event) => setTyping(event.target.value.replace(/[^\d.]/g, ""))}
                onBlur={commitTyped}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitTyped()
                  if (event.key === "Escape") setTyping(null)
                }}
                className="h-[3.25rem] w-44 min-w-0 border-b border-white/25 bg-transparent text-[3.25rem] font-extralight leading-none tracking-tight tabular-nums text-foreground outline-none"
              />
            )}
            <span className="type-hud-unit pb-1.5">{unit}</span>
          </div>
        </div>

        <div className="mt-4 border-t border-white/[0.06] pt-1">
          <RulerPicker
            label="Weight"
            valueText={`${draft.weight.toFixed(1)} ${kg ? "kilograms" : "pounds"}`}
            value={draft.weight}
            onChange={setWeight}
            min={min}
            max={max}
            step={0.1}
            tickPx={9}
            majorEvery={10}
            midEvery={5}
          />
        </div>
      </section>

      <p className="ob-rise type-hud-caption mt-3 px-0.5" style={rise(3)}>
        Drag the scale, or tap the number to type it.
      </p>
    </div>
  )
}

/* ─── body ───────────────────────────────────────────────── */

const SEX_LABELS: Record<Sex, string> = { male: "Male", female: "Female" }

export function BodyStep() {
  const { draft, update } = useWizard()
  const inches = Math.round(draft.heightCm / CM_PER_INCH)
  const patch = (next: Parameters<typeof update>[0]) => update({ ...next, customTargets: null })

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="body" title="A few details for the math">
        Resting metabolism depends on sex, age and height. These are only used to work out your
        calories.
      </StepHeading>

      <section className="ob-rise" style={rise(2)}>
        <p className="type-hud-micro mb-2 px-0.5">Sex</p>
        <AreaSegmented
          label="Sex"
          value={draft.sex}
          onChange={(sex) => patch({ sex })}
          options={SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))}
        />
        <p className="type-hud-caption mt-2 px-0.5">
          The equation only has two settings. Pick the one closer to your hormone profile.
        </p>
      </section>

      <section className="ob-area-card ob-rise mt-4 pt-3.5" style={rise(3)} aria-label="Age">
        <div className="flex items-baseline justify-between gap-3 px-3.5">
          <p className="type-hud-micro">Age</p>
          <p className="text-lg font-semibold leading-none tabular-nums tracking-tight text-foreground">
            {draft.ageYears}
            <span className="ml-1 text-xs font-normal text-muted-foreground">years</span>
          </p>
        </div>
        <div className="mt-2 border-t border-white/[0.06] pt-1">
          <RulerPicker
            label="Age"
            valueText={`${draft.ageYears} years`}
            value={draft.ageYears}
            onChange={(ageYears) => patch({ ageYears })}
            min={AGE_MIN_YEARS}
            max={AGE_MAX_YEARS}
            step={1}
            tickPx={16}
            majorEvery={5}
          />
        </div>
      </section>

      <section className="ob-area-card ob-rise mt-2.5 pt-3.5" style={rise(4)} aria-label="Height">
        <div className="flex items-baseline justify-between gap-3 px-3.5">
          <p className="type-hud-micro">Height</p>
          <p className="text-lg font-semibold leading-none tabular-nums tracking-tight text-foreground">
            {formatHeight(draft.heightCm)}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {Math.round(draft.heightCm)} cm
            </span>
          </p>
        </div>
        <div className="mt-2 border-t border-white/[0.06] pt-1">
          <RulerPicker
            label="Height"
            valueText={`${formatHeight(draft.heightCm)}`}
            value={inches}
            onChange={(value) => patch({ heightCm: value * CM_PER_INCH })}
            min={48}
            max={90}
            step={1}
            tickPx={16}
            majorEvery={12}
            midEvery={6}
            labelEvery={12}
            formatLabel={(value) => `${Math.round(value / 12)}′`}
          />
        </div>
      </section>
    </div>
  )
}

/* ─── activity ───────────────────────────────────────────── */

/**
 * Activity drawn as a level meter in the shape of the hub's step bars: one
 * more bar lit for each level up.
 */
function LevelMeter({ level, total, selected }: { level: number; total: number; selected: boolean }) {
  return (
    <span className="flex h-7 items-end gap-[3px]">
      {Array.from({ length: total }, (_, index) => {
        const lit = index < level
        return (
          <span
            key={index}
            className="w-[5px] rounded-full transition-[background-color,box-shadow] duration-300"
            style={{
              height: `${38 + (index / Math.max(total - 1, 1)) * 62}%`,
              background: lit
                ? selected
                  ? "var(--ob-area)"
                  : "color-mix(in srgb, var(--ob-area) 45%, transparent)"
                : "oklch(1 0 0 / 9%)",
              boxShadow:
                lit && selected ? "0 0 8px color-mix(in srgb, var(--ob-area) 55%, transparent)" : undefined,
            }}
          />
        )
      })}
    </span>
  )
}

export function ActivityStep() {
  const { draft, update, prefill } = useWizard()
  const steps = prefill.avgDailySteps
  const suggested = suggestActivityLevel(steps)

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="activity" title="How active is a normal day?">
        {steps != null
          ? "Your synced steps picked a starting point. Count your job and your training too, then adjust if it is off."
          : "Count your job, your steps and your training together. Pick the closest fit, not your best week."}
      </StepHeading>

      {steps != null ? (
        <div className="ob-rise mb-2.5 px-0.5" style={rise(2)}>
          <CardHeading title="Last 14 days">
            <span className="font-semibold text-foreground">{steps.toLocaleString("en-US")}</span> steps
            a day
          </CardHeading>
        </div>
      ) : null}

      <div role="radiogroup" aria-label="Activity level" className="space-y-2">
        {ACTIVITY_LEVELS.map((level, index) => {
          const definition = ACTIVITY_LEVEL_DEFINITIONS[level]
          const selected = draft.activity === level
          return (
            <ChoiceCard
              key={level}
              index={3 + index}
              selected={selected}
              onSelect={() => update({ activity: level, customTargets: null })}
              glyph={<LevelMeter level={index + 1} total={ACTIVITY_LEVELS.length} selected={selected} />}
              title={definition.label}
              description={definition.description}
              badge={suggested === level ? <Chip>Matches your steps</Chip> : null}
              className="items-center py-3"
            />
          )
        })}
      </div>
    </div>
  )
}
