"use client"

import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import {
  Activity,
  ArrowRight,
  Check,
  CheckSquare,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  HeartPulse,
  Info,
  Moon,
  NotebookPen,
  PenLine,
  RefreshCw,
  Sparkles,
  Trophy,
} from "lucide-react"
import { GradeLetterBadge } from "@/components/progress/DailyGradeBadge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { GRADE_POINTS } from "@/lib/community"
import {
  A_FLOOR_CARDIO_ONLY_MINUTES,
  A_FLOOR_CARDIO_WITH_STEPS_MINUTES,
  A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES,
  A_FLOOR_STEPS_WITH_WORKOUT,
  A_LINE,
  B_LINE,
  BASE_MAX_POINTS,
  CALORIE_OVERSHOOT_ZERO,
  FOOD_BONUS_MAX,
  GRADE_POINT_WEIGHTS,
  INACTIVE_STEPS_MAX,
  REAL_CARDIO_MINUTES,
  SYNCED_ONLY_XP_FACTOR,
  cardioEffortMultiplier,
  type DailyGrade,
} from "@/lib/grid-progress"
import { cn } from "@/lib/utils"

/** Point components in bar order; colors follow the community card's tracker icons. */
const POINT_PARTS: {
  key: keyof typeof GRADE_POINT_WEIGHTS
  label: string
  icon: LucideIcon
  text: string
  bar: string
}[] = [
  { key: "workout", label: "Workout", icon: Dumbbell, text: "text-amber-300", bar: "bg-amber-300" },
  { key: "cardio", label: "Cardio", icon: Activity, text: "text-teal-300", bar: "bg-teal-300" },
  { key: "steps", label: "Steps", icon: Footprints, text: "text-sky-300", bar: "bg-sky-300" },
  { key: "sleep", label: "Sleep", icon: Moon, text: "text-indigo-300", bar: "bg-indigo-300" },
  { key: "water", label: "Water", icon: Droplets, text: "text-blue-400", bar: "bg-blue-400" },
  { key: "habits", label: "Habits", icon: CheckSquare, text: "text-lime-300", bar: "bg-lime-300" },
  { key: "journal", label: "Journal", icon: NotebookPen, text: "text-pink-300", bar: "bg-pink-300" },
]

/** Cardio-minute multiplier range from heart rate (easiest zone → hardest zone). */
const HR_EASY = cardioEffortMultiplier(1, 100)
const HR_HARD = cardioEffortMultiplier(100, 100)

const GRADE_CAPTIONS: { grade: DailyGrade; caption: string }[] = [
  { grade: "S", caption: "full combo" },
  { grade: "A", caption: `${A_LINE}+` },
  { grade: "B", caption: `${B_LINE}+` },
  { grade: "C", caption: "any active day" },
  { grade: "F", caption: "dead day" },
]

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-foreground/80">
          {title}
        </h3>
        {aside && <span className="text-[9px] uppercase tracking-wide text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/** One icon chip in a recipe: tracker icon plus an optional number/qualifier. */
function Token({
  icon: Icon,
  tone,
  value,
  label,
  crossed,
}: {
  icon: LucideIcon
  tone: string
  value?: string
  /** Screen-reader text for the chip. */
  label: string
  crossed?: boolean
}) {
  return (
    <span className="relative inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-foreground/90">
      <Icon className={cn("size-3.5 shrink-0", tone, crossed && "opacity-50")} aria-hidden />
      {value && <span aria-hidden>{value}</span>}
      {crossed && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-1 top-1/2 h-px -rotate-[20deg] bg-rose-300"
        />
      )}
      <span className="sr-only">{label}</span>
    </span>
  )
}

const Plus = () => (
  <span aria-hidden className="text-muted-foreground/60">
    +
  </span>
)

function Badge({ grade, className }: { grade: DailyGrade; className?: string }) {
  return (
    <GradeLetterBadge
      grade={grade}
      className={cn("size-7 rounded-lg", className)}
      letterClassName="text-sm"
    />
  )
}

/** Icon recipe → arrow → grade badge. */
function Recipe({ children, result }: { children: ReactNode; result: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{children}</span>
      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
      <span className="flex shrink-0 items-center gap-1">{result}</span>
    </li>
  )
}

const workout = <Token icon={Dumbbell} tone="text-amber-300" label="workout" />
const cardio = (minutes: number) => (
  <Token
    icon={Activity}
    tone="text-teal-300"
    value={`${minutes}m`}
    label={`${minutes}+ minutes of cardio`}
  />
)
const stepGoal = <Token icon={Footprints} tone="text-sky-300" value="goal" label="step goal hit" />
const workoutSteps = (
  <Token
    icon={Footprints}
    tone="text-sky-300"
    value={`${A_FLOOR_STEPS_WITH_WORKOUT / 1000}k`}
    label={`${A_FLOOR_STEPS_WITH_WORKOUT.toLocaleString()}+ steps`}
  />
)

/**
 * The single member-facing explanation of day grades (grade v3) and leaderboard ranking,
 * opened from the (i) beside the Community day heading — drawn as an infographic. Every
 * number comes from `src/lib/grid-progress.ts` (`GRADE_POINT_WEIGHTS`, `A_LINE`, `B_LINE`,
 * the floor minutes, `cardioEffortMultiplier`, `SYNCED_ONLY_XP_FACTOR`) or
 * `src/lib/community.ts` (`GRADE_POINTS`); the recipes mirror `rubricFloor`,
 * `rubricCeiling`, `isInactiveDay` and `isFullComboDay` — keep them in step.
 *
 * Also used by the Progress screen (`ProgressScreen` → TodayBoard) with a text `label`
 * trigger, so both surfaces show this one explainer and can never disagree.
 */
export function GradeRulesInfo({ label }: { label?: string } = {}) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          label ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            />
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="How grades and ranking work"
              className="-mr-1.5 shrink-0 text-muted-foreground/70 hover:text-foreground"
            />
          )
        }
      >
        <Info className={label ? "size-3.5" : "size-4"} aria-hidden />
        {label}
      </DialogTrigger>
      <DialogContent className="glass-frost max-h-[min(88dvh,calc(100dvh-1rem))] min-h-0 w-[min(100%,calc(100vw-1rem))] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-8">How grades and ranking work</DialogTitle>
          <DialogDescription className="text-xs">
            Day score out of {BASE_MAX_POINTS} → grade → XP
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-xs text-muted-foreground">
          {/* POINTS: one bar totaling 100, food bonus outside it */}
          <Section title="Points" aside={`= ${BASE_MAX_POINTS}`}>
            <div
              className="flex h-6 overflow-hidden rounded-md ring-1 ring-white/10"
              role="img"
              aria-label={POINT_PARTS.map(
                (p) => `${p.label} ${GRADE_POINT_WEIGHTS[p.key]}`,
              ).join(", ")}
            >
              {POINT_PARTS.map((p) => {
                const points = GRADE_POINT_WEIGHTS[p.key]
                return (
                  <span
                    key={p.key}
                    style={{ flexGrow: points, flexBasis: 0 }}
                    className={cn(
                      "flex min-w-0 items-center justify-center border-r border-black/30 text-[10px] font-bold text-black/75 last:border-r-0",
                      p.bar,
                    )}
                  >
                    {points >= 8 ? points : null}
                  </span>
                )
              })}
            </div>
            <ul className="grid grid-cols-4 gap-1.5">
              {POINT_PARTS.map((p) => (
                <li
                  key={p.key}
                  className="flex flex-col items-center rounded-lg bg-white/[0.035] px-1 py-1.5"
                >
                  <p.icon className={cn("size-4", p.text)} aria-hidden />
                  <span className="font-kelly-slab text-lg leading-tight text-foreground">
                    {GRADE_POINT_WEIGHTS[p.key]}
                  </span>
                  <span className="text-[10px] leading-none">{p.label}</span>
                </li>
              ))}
              <li className="flex flex-col items-center rounded-lg border border-dashed border-orange-300/50 bg-orange-400/[0.06] px-1 py-1.5">
                <Flame className="size-4 text-orange-300" aria-hidden />
                <span className="font-kelly-slab text-lg leading-tight text-orange-200">
                  +{FOOD_BONUS_MAX}
                </span>
                <span className="text-[10px] leading-none text-orange-200/80">Food bonus</span>
              </li>
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px]">
              <span className="inline-flex items-center gap-1">
                <Activity className="size-3.5 text-teal-300" aria-hidden />
                <HeartPulse className="size-3.5 text-rose-300" aria-hidden />
                <span>easy ×{HR_EASY}</span>
                <span
                  aria-hidden
                  className="h-1.5 w-10 rounded-full bg-gradient-to-r from-teal-300/40 via-teal-300 to-rose-400"
                />
                <span>hard ×{HR_HARD}</span>
                <span className="sr-only">
                  cardio minutes weighted by heart rate: harder sessions count more
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-orange-200/80">
                <Flame className="size-3.5 text-orange-300" aria-hidden />
                full on goal, fades to 0 by {Math.round(CALORIE_OVERSHOOT_ZERO * 100)}% off · no
                log never lowers a grade
              </span>
            </div>
          </Section>

          {/* GRADES */}
          <Section title="Grades">
            <ul className="grid grid-cols-5 gap-1 text-center">
              {GRADE_CAPTIONS.map(({ grade, caption }) => (
                <li key={grade} className="flex flex-col items-center gap-1">
                  <Badge grade={grade} className="size-9" />
                  <span className="text-[10px] font-semibold leading-tight text-foreground/85">
                    {caption}
                  </span>
                </li>
              ))}
            </ul>
            <p className="flex flex-wrap items-center justify-center gap-1 text-[10px]">
              <Badge grade="F" className="size-5" />
              <span aria-hidden>=</span>
              <Token
                icon={Footprints}
                tone="text-sky-300"
                value={`<${INACTIVE_STEPS_MAX.toLocaleString()}`}
                label={`under ${INACTIVE_STEPS_MAX.toLocaleString()} steps`}
              />
              <Plus />
              <Token icon={Dumbbell} tone="text-amber-300" label="no workout" crossed />
              <Plus />
              <Token icon={Activity} tone="text-teal-300" label="no cardio" crossed />
            </p>
          </Section>

          {/* GUARANTEED MINIMUMS */}
          <Section title="Guaranteed minimums" aside="at least">
            <ul className="space-y-1.5">
              <Recipe result={<Badge grade="A" />}>
                {workout}
                <Plus />
                {cardio(A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES)}
              </Recipe>
              <Recipe result={<Badge grade="A" />}>
                {workout}
                <Plus />
                {workoutSteps}
              </Recipe>
              <Recipe result={<Badge grade="A" />}>{cardio(A_FLOOR_CARDIO_ONLY_MINUTES)}</Recipe>
              <Recipe result={<Badge grade="A" />}>
                {stepGoal}
                <Plus />
                {cardio(A_FLOOR_CARDIO_WITH_STEPS_MINUTES)}
              </Recipe>
              <Recipe result={<Badge grade="B" />}>{workout}</Recipe>
              <Recipe result={<Badge grade="B" />}>{cardio(REAL_CARDIO_MINUTES)}</Recipe>
              <Recipe result={<Badge grade="B" />}>{stepGoal}</Recipe>
            </ul>
          </Section>

          {/* STEPS-ONLY CAP: never an A */}
          <Section title="Steps only · never A" aside="at most">
            <ul className="space-y-1.5">
              {[
                { value: "goal", label: "step goal hit", grade: "B" as const },
                { value: "<goal", label: "under step goal", grade: "C" as const },
              ].map((row) => (
                <Recipe
                  key={row.grade}
                  result={
                    <>
                      <span className="relative opacity-40" aria-hidden>
                        <Badge grade="A" />
                        <span className="absolute inset-x-0.5 top-1/2 h-0.5 -rotate-45 rounded bg-rose-300" />
                      </span>
                      <Badge grade={row.grade} />
                    </>
                  }
                >
                  <Token icon={Footprints} tone="text-sky-300" value={row.value} label={row.label} />
                  <Plus />
                  <Token icon={Dumbbell} tone="text-amber-300" label="no workout" crossed />
                  <Plus />
                  <Token icon={Activity} tone="text-teal-300" label="no cardio" crossed />
                </Recipe>
              ))}
            </ul>
          </Section>

          {/* S TIER */}
          <Section title="S tier · full combo">
            <ul>
              <Recipe result={<Badge grade="S" className="size-9" />}>
                {[
                  workout,
                  cardio(REAL_CARDIO_MINUTES),
                  stepGoal,
                  <Token
                    key="food"
                    icon={Flame}
                    tone="text-orange-300"
                    value="on goal"
                    label="food logged on calorie goal"
                  />,
                ].map((token, i) => (
                  <span key={i} className="inline-flex items-center gap-0.5">
                    <Check className="size-3.5 text-emerald-300" aria-hidden />
                    {token}
                  </span>
                ))}
              </Recipe>
            </ul>
          </Section>

          {/* RANKING */}
          <Section title="Ranking">
            <ol className="flex items-stretch gap-1.5 text-center">
              {[
                { icon: Gauge, label: "Day score", sub: "food incl.", tone: "text-foreground/80" },
                { icon: Sparkles, label: "XP", sub: "= score", tone: "text-primary" },
                { icon: Trophy, label: "Leaderboard", sub: "Month · All Time", tone: "text-amber-300" },
              ].map((node, i) => (
                <li key={node.label} className="flex flex-1 items-center gap-1.5">
                  {i > 0 && (
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
                  )}
                  <span className="flex flex-1 flex-col items-center rounded-lg bg-white/[0.035] px-1 py-1.5">
                    <node.icon className={cn("size-4", node.tone)} aria-hidden />
                    <span className="text-[11px] font-semibold text-foreground">{node.label}</span>
                    <span className="text-[9px] leading-tight">{node.sub}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <span className="flex items-center gap-1.5 rounded-lg border border-emerald-300/30 bg-emerald-400/[0.07] px-2 py-1">
                <PenLine className="size-3.5 text-emerald-300" aria-hidden />
                <span>You log something</span>
                <span className="ml-auto font-kelly-slab text-sm text-emerald-200">100%</span>
              </span>
              <span className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.035] px-2 py-1">
                <RefreshCw className="size-3.5" aria-hidden />
                <span>Synced only</span>
                <span className="ml-auto font-kelly-slab text-sm text-foreground/80">
                  {Math.round(SYNCED_ONLY_XP_FACTOR * 100)}%
                </span>
              </span>
            </div>
          </Section>

          <p className="border-t border-white/10 pt-2 text-[10px] leading-relaxed text-muted-foreground/80">
            # on a card = rank of that day&apos;s score · Avg grade:{" "}
            {(Object.keys(GRADE_POINTS) as DailyGrade[])
              .map((grade) => `${grade} ${GRADE_POINTS[grade]}`)
              .join(" · ")}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
