"use client"

import { useEffect, useId, useState, type CSSProperties } from "react"
import { Check, Flame, Minus, Plus, RotateCcw } from "lucide-react"
import {
  KCAL_PER_G,
  PACES,
  PACE_LABELS,
  PACE_PERCENT_PER_WEEK,
  TARGET_LIMITS,
  applyMacroEdit,
  macroCalorieShares,
  validateMacroTargets,
  type MacroKey,
} from "@/lib/onboarding/nutrition"
import type { DerivedPlan } from "@/lib/onboarding/wizard"
import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { LB_PER_KG } from "@/lib/entry-limits"
import { pillLinkClass } from "@/components/ui/styles"
import {
  AreaSegmented,
  CardHeading,
  Chip,
  NumberStepper,
  StepHeading,
  rise,
  stepOnGrid,
  useTween,
  useWizard,
} from "@/components/onboarding/parts"
import { hapticSelect } from "@/components/onboarding/haptics"

/** How long the plan "works" before it is shown. Enough to register, not to wait on. */
const CALCULATING_MS = 2400

/** Same colours, letters and order the food log uses for the three macros. */
const MACRO_COLOR: Record<MacroKey, string> = {
  protein: "#38bdf8",
  fat: "#fbbf24",
  carbs: "#4ade80",
}
const MACRO_LABEL: Record<MacroKey, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat" }
const MACRO_LETTER: Record<MacroKey, string> = { protein: "P", fat: "F", carbs: "C" }
const MACRO_ORDER: MacroKey[] = ["protein", "fat", "carbs"]

/** The amber the hub draws its goal lines in. */
const GOAL_LINE = "#fbbf24"

function signed(value: number, digits = 0): string {
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return value < 0 ? `−${abs}` : value > 0 ? `+${abs}` : abs
}

/* ─── dial ───────────────────────────────────────────────── */

const DIAL_RADIUS = 50
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS

/** The tick marks round a dial, as on the grade emblem. */
function DialTicks() {
  return (
    <>
      {Array.from({ length: 40 }, (_, index) => (
        <line
          key={index}
          x1="60"
          y1="2"
          x2="60"
          y2={index % 5 === 0 ? 6.5 : 4.5}
          stroke="oklch(0.6 0.02 250)"
          strokeWidth={index % 5 === 0 ? 1 : 0.6}
          opacity={index % 5 === 0 ? 0.5 : 0.25}
          transform={`rotate(${index * 9} 60 60)`}
        />
      ))}
    </>
  )
}

/* ─── calculating ────────────────────────────────────────── */

function Calculating({ lines }: { lines: string[] }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-1 py-8 text-center" role="status">
      <div className="relative grid size-[8.5rem] place-items-center">
        <div
          aria-hidden
          className="absolute inset-[14%] rounded-full"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--ob-area) 22%, transparent) 0%, transparent 70%)",
          }}
        />
        <svg viewBox="0 0 120 120" fill="none" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <DialTicks />
          <circle cx="60" cy="60" r={DIAL_RADIUS} stroke="oklch(1 0 0 / 7%)" strokeWidth="7" />
          <circle
            cx="60"
            cy="60"
            r={DIAL_RADIUS}
            stroke="var(--ob-area)"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength={100}
            className="ob-calc-arc"
            style={
              {
                "--ob-calc-ms": `${CALCULATING_MS}ms`,
                filter: "drop-shadow(0 0 7px color-mix(in srgb, var(--ob-area) 60%, transparent))",
              } as CSSProperties
            }
          />
        </svg>
        <CalculatingPercent />
      </div>
      <p className="ob-title mt-6">Building your plan</p>
      <ul className="mt-4 space-y-2 text-left">
        {lines.map((line, index) => (
          <li
            key={line}
            className="ob-calc-line flex items-center gap-2 text-xs text-muted-foreground"
            style={{ animationDelay: `${200 + index * (CALCULATING_MS / (lines.length + 0.6))}ms` }}
          >
            <span className="ob-tile size-5 rounded-full" aria-hidden>
              <Check className="size-3" strokeWidth={3} />
            </span>
            {line}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CalculatingPercent() {
  const [target, setTarget] = useState(0)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setTarget(100))
    return () => cancelAnimationFrame(frame)
  }, [])
  const value = useTween(target, { from: 0, ms: CALCULATING_MS })
  return (
    <span className="relative text-[1.75rem] font-semibold leading-none tabular-nums tracking-tight text-foreground" aria-hidden>
      {Math.round(value)}
      <span className="text-sm font-medium text-muted-foreground">%</span>
    </span>
  )
}

/* ─── calorie dial ───────────────────────────────────────── */

/**
 * The daily target as a dial: the arc is what you eat, the amber notch is what
 * you burn. On a cut the arc stops short of the notch; on a bulk it runs past.
 */
function CalorieDial({
  calories,
  maintenance,
  onChange,
}: {
  calories: number
  maintenance: number
  onChange: (value: number) => void
}) {
  const gradientId = useId()
  const [text, setText] = useState<string | null>(null)
  const { min, max } = TARGET_LIMITS.calories
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const commit = () => {
    if (text == null) return
    const parsed = Number.parseFloat(text)
    if (Number.isFinite(parsed)) onChange(clamp(Math.round(parsed)))
    setText(null)
  }
  const bump = (direction: 1 | -1) => {
    hapticSelect()
    onChange(clamp(stepOnGrid(calories, 25, direction)))
  }

  const scale = Math.max(calories, maintenance, 1)
  const lit = Math.min(1, calories / scale)
  // Angle of the maintenance notch, measured the way the arc is drawn.
  const notch = (Math.min(1, maintenance / scale) * 360 * Math.PI) / 180
  const notchPoint = (radius: number) => ({
    x: 60 + radius * Math.cos(notch),
    y: 60 + radius * Math.sin(notch),
  })
  const inner = notchPoint(DIAL_RADIUS - 6.5)
  const outer = notchPoint(DIAL_RADIUS + 6.5)

  return (
    <div className="flex items-center justify-center gap-3.5">
      <button
        type="button"
        aria-label="Decrease Daily calories"
        disabled={calories <= min}
        onClick={() => bump(-1)}
        className="ob-round size-11"
      >
        <Minus className="size-4" />
      </button>

      <div className="relative size-[10rem] shrink-0">
        <div
          aria-hidden
          className="absolute inset-[14%] rounded-full"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--ob-area) 24%, transparent) 0%, transparent 70%)",
          }}
        />
        <svg viewBox="0 0 120 120" fill="none" className="relative size-full -rotate-90 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--ob-area)" />
              <stop offset="100%" stopColor="var(--ob-area)" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <DialTicks />
          <circle cx="60" cy="60" r={DIAL_RADIUS} stroke="oklch(1 0 0 / 7%)" strokeWidth="7" />
          <circle
            cx="60"
            cy="60"
            r={DIAL_RADIUS}
            stroke={`url(#${gradientId})`}
            strokeWidth="7"
            strokeLinecap="round"
            className="ob-ring-arc"
            style={
              {
                "--circ": DIAL_CIRCUMFERENCE,
                "--off": DIAL_CIRCUMFERENCE * (1 - lit),
                filter: "drop-shadow(0 0 7px color-mix(in srgb, var(--ob-area) 60%, transparent))",
              } as CSSProperties
            }
          />
          <line
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            stroke={GOAL_LINE}
            strokeWidth="2"
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 4px ${GOAL_LINE}99)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Flame
            className="size-4"
            style={{
              color: "var(--ob-area)",
              filter: "drop-shadow(0 0 6px color-mix(in srgb, var(--ob-area) 55%, transparent))",
            }}
            aria-hidden
          />
          {text == null ? (
            <button
              type="button"
              aria-label={`Daily calories: ${calories.toLocaleString("en-US")} cal. Tap to type a value.`}
              onClick={() => setText(String(calories))}
              className="mt-1 rounded-lg px-1 text-[2rem] font-semibold leading-none tabular-nums tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-white/40"
            >
              <span key={calories} className="ob-tick">
                {calories.toLocaleString("en-US")}
              </span>
            </button>
          ) : (
            <input
              autoFocus
              inputMode="numeric"
              aria-label="Daily calories"
              value={text}
              onChange={(event) => setText(event.target.value.replace(/[^\d.]/g, ""))}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit()
                if (event.key === "Escape") setText(null)
              }}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-1 h-9 w-24 border-b border-white/25 bg-transparent text-center text-[1.75rem] font-semibold leading-none tabular-nums tracking-tight text-foreground outline-none"
            />
          )}
          <span className="type-hud-unit mt-1.5">cal a day</span>
        </div>
      </div>

      <button
        type="button"
        aria-label="Increase Daily calories"
        disabled={calories >= max}
        onClick={() => bump(1)}
        className="ob-round size-11"
      >
        <Plus className="size-4" />
      </button>
    </div>
  )
}

/* ─── plan ───────────────────────────────────────────────── */

export function PlanStep() {
  const { draft, update, plan } = useWizard()
  const [calculating, setCalculating] = useState(!draft.planRevealed)

  useEffect(() => {
    if (!calculating) return
    const timer = window.setTimeout(() => {
      setCalculating(false)
      update({ planRevealed: true })
    }, CALCULATING_MS + 250)
    return () => window.clearTimeout(timer)
  }, [calculating, update])

  if (!plan || !draft.mode) {
    return (
      <div className="px-1 pb-6 pt-3">
        <StepHeading step="plan" title="A few answers are missing">
          Go back and finish the earlier steps, then your plan will be worked out here.
        </StepHeading>
      </div>
    )
  }

  if (calculating) {
    return (
      <Calculating
        lines={
          plan.source === "measured" && plan.measured
            ? [
                `Reading ${plan.measured.completeDays} days of your food log`,
                "Fitting your weight trend",
                "Balancing your macros",
              ]
            : ["Estimating your resting metabolism", "Adding your daily activity", "Balancing your macros"]
        }
      />
    )
  }

  return <PlanReveal plan={plan} mode={draft.mode} />
}

function PlanReveal({ plan, mode }: { plan: DerivedPlan; mode: CalorieGoalMode }) {
  const { draft, update, prefill } = useWizard()
  const maintenance = useTween(plan.maintenanceKcal, { from: 0, ms: 1100 })
  const { targets } = plan
  const shares = macroCalorieShares(targets)
  const targetError = validateMacroTargets(targets)
  const unitLabel = prefill.weightUnit === "kg" ? "kg" : "lb"
  const perWeek =
    prefill.weightUnit === "kg" ? plan.target.lbPerWeek / LB_PER_KG : plan.target.lbPerWeek
  const gap = targets.calories - plan.maintenanceKcal

  const edit = (field: "calories" | MacroKey, value: number) =>
    update({ customTargets: applyMacroEdit(targets, { field, value }) })

  const savedCalories = prefill.targets.calories
  const offerSaved =
    savedCalories != null && !plan.edited && Math.abs(savedCalories - plan.recommended.calories) >= 25

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="plan" title="Here are your numbers" />

      <section className="ob-hero-card ob-rise" style={rise(1)}>
        {/* What you burn */}
        <div className="p-3.5" role="group" aria-label="Maintenance calories">
          <div className="flex items-center justify-between gap-3">
            <p className="type-hud-micro">Maintenance</p>
            <Chip tone={plan.source === "measured" ? "area" : "quiet"}>
              {plan.source === "measured" ? "Measured" : "Estimated"}
            </Chip>
          </div>
          <p className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-[1.75rem] font-semibold leading-none tabular-nums tracking-tight text-foreground">
              {(Math.round(maintenance / 10) * 10).toLocaleString("en-US")}
            </span>
            <span className="text-xs text-muted-foreground">cal a day</span>
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {plan.source === "measured" && plan.measured
              ? `Read from ${plan.measured.completeDays} fully logged days of food against your weight trend. This is what your body has actually been burning.`
              : "Estimated from your resting metabolism (Mifflin-St Jeor) and your activity. A measured figure replaces it once you have a few weeks of food and weigh-ins logged."}
          </p>
          {plan.measured ? (
            <AreaSegmented
              className="mt-3"
              label="Maintenance source"
              value={plan.source}
              onChange={(source) => update({ maintenanceSource: source, customTargets: null })}
              options={[
                {
                  value: "measured" as const,
                  label: "Your data",
                  sub: `${(Math.round(plan.measured.kcal / 10) * 10).toLocaleString("en-US")} cal`,
                },
                {
                  value: "formula" as const,
                  label: "Formula",
                  sub: `${plan.formulaKcal.toLocaleString("en-US")} cal`,
                },
              ]}
            />
          ) : null}
        </div>

        {/* How fast */}
        {mode !== "maintain" ? (
          <div className="border-t border-white/[0.07] p-3.5">
            <p className="type-hud-micro mb-2">{mode === "cut" ? "How fast to lose" : "How fast to gain"}</p>
            <AreaSegmented
              label="Pace"
              value={draft.pace}
              onChange={(pace) => update({ pace, customTargets: null })}
              options={PACES.map((pace) => ({
                value: pace,
                label: PACE_LABELS[pace],
                sub: `${PACE_PERCENT_PER_WEEK[mode][pace]}% a week`,
              }))}
            />
          </div>
        ) : null}

        {/* What you eat */}
        <div className="border-t border-white/[0.07] p-3.5" role="group" aria-label="Daily target">
          <div className="flex items-center justify-between gap-3">
            <p className="type-hud-micro">Daily target</p>
            {plan.edited ? <Chip tone="quiet">Edited</Chip> : <Chip>Recommended</Chip>}
          </div>
          <div className="mt-3">
            <CalorieDial
              calories={targets.calories}
              maintenance={plan.maintenanceKcal}
              onChange={(value) => edit("calories", value)}
            />
          </div>
          <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
            <span key={targets.calories} className="ob-tick font-medium text-foreground">
              {gap === 0
                ? "At maintenance"
                : `${Math.abs(gap).toLocaleString("en-US")} cal ${gap < 0 ? "under" : "over"} maintenance`}
            </span>
            {mode !== "maintain" && !plan.edited ? (
              <>
                {" · "}
                {signed(perWeek, 1)} {unitLabel} a week
              </>
            ) : null}
          </p>
          <p className="type-hud-caption mt-1 flex items-center justify-center gap-1.5">
            <span aria-hidden className="h-0.5 w-2.5 rounded-full" style={{ background: GOAL_LINE }} />
            marks your maintenance
          </p>
          {plan.target.limited && !plan.edited ? (
            <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
              Softened: theGRID never recommends cutting more than a quarter below maintenance.
            </p>
          ) : null}
        </div>
      </section>

      {/* Macros */}
      <section className="ob-area-card ob-rise mt-2.5 p-3.5" style={rise(2)} aria-label="Daily targets">
        <CardHeading title="Macros">
          {MACRO_ORDER.map((macro, index) => (
            <span key={macro}>
              {index > 0 ? " · " : null}
              <span className="font-semibold text-foreground">{targets[macro]}</span>{" "}
              <span className="font-bold" style={{ color: MACRO_COLOR[macro] }}>
                {MACRO_LETTER[macro]}
              </span>
            </span>
          ))}
        </CardHeading>

        <div className="ob-macro-bar mt-3" aria-hidden>
          {MACRO_ORDER.map((macro, index) => (
            <span
              key={macro}
              style={
                {
                  "--share": Math.max(shares[macro], 0.02),
                  "--i": index,
                  backgroundColor: MACRO_COLOR[macro],
                } as CSSProperties
              }
            />
          ))}
        </div>

        <ul className="mt-3 divide-y divide-white/[0.06]">
          {MACRO_ORDER.map((macro) => (
            <li key={macro} className="flex items-center gap-2.5 py-2.5">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-lg border text-xs font-bold"
                style={{
                  color: MACRO_COLOR[macro],
                  borderColor: `${MACRO_COLOR[macro]}40`,
                  background: `${MACRO_COLOR[macro]}14`,
                }}
              >
                {MACRO_LETTER[macro]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-tight text-foreground">
                  {MACRO_LABEL[macro]}
                </span>
                <span className="mt-0.5 block truncate text-[11px] tabular-nums text-muted-foreground">
                  {Math.round(shares[macro] * 100)}% ·{" "}
                  {macro === "protein" && plan.weightLb > 0
                    ? `${(targets.protein / plan.weightLb).toFixed(2)} g/lb`
                    : `${(targets[macro] * KCAL_PER_G[macro]).toLocaleString("en-US")} cal`}
                </span>
              </span>
              <NumberStepper
                className="w-[8.75rem] shrink-0"
                label={MACRO_LABEL[macro]}
                unit="g"
                value={targets[macro]}
                onChange={(value) => edit(macro, value)}
                step={5}
                min={TARGET_LIMITS[macro].min}
                max={TARGET_LIMITS[macro].max}
              />
            </li>
          ))}
        </ul>

        {targetError ? (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {targetError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/[0.06] pt-2.5">
          {plan.edited ? (
            <button type="button" onClick={() => update({ customTargets: null })} className={pillLinkClass}>
              <RotateCcw className="size-3" aria-hidden />
              Back to recommended
            </button>
          ) : (
            <span className="type-hud-caption">Tap any number to type it.</span>
          )}
          {offerSaved && savedCalories != null ? (
            <button type="button" onClick={() => edit("calories", savedCalories)} className={pillLinkClass}>
              Keep my current {savedCalories.toLocaleString("en-US")} cal
            </button>
          ) : null}
        </div>
      </section>
    </div>
  )
}
