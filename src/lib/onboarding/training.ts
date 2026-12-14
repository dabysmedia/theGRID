/**
 * Setup-wizard training logic: what a training goal means for the coach's style,
 * and which split fits a weekly frequency.
 *
 * Pure helpers shared by the wizard and the onboarding API.
 */

import type { TrainingStyle } from "@/lib/workouts/training-style"
import {
  TRAINING_SPLITS,
  TRAINING_SPLIT_DEFINITIONS,
  type TrainingSplit,
} from "@/lib/workouts/training-split"

export const TRAINING_GOALS = ["hypertrophy", "strength", "health"] as const
export type TrainingGoal = (typeof TRAINING_GOALS)[number]

export const TRAINING_GOAL_DEFINITIONS: Record<
  TrainingGoal,
  {
    label: string
    description: string
    /** Coach style this goal switches the profile to. */
    style: TrainingStyle
    /** The prescription in a few words, e.g. "5 × 5". */
    prescription: string
    points: string[]
  }
> = {
  hypertrophy: {
    label: "Build muscle",
    description: "Size first. Moderate loads, more total work.",
    style: "science_based",
    prescription: "8–12 reps",
    points: ["8–12 reps a set", "Sets added when you are recovering well", "2 reps left in the tank"],
  },
  strength: {
    label: "Get stronger",
    description: "Heavier bar, fewer reps, long rests.",
    style: "strength",
    prescription: "5 × 5",
    points: ["Five sets of five", "Weight goes up when all five sets land", "2 reps left in the tank"],
  },
  health: {
    label: "Stay healthy",
    description: "Feel good, move well, keep it sustainable.",
    style: "general",
    prescription: "3 × 10–15",
    points: ["Three sets of 10–15", "Lighter loads, clean reps", "Stop 3 reps short of failure"],
  },
}

export function parseTrainingGoal(value: unknown): TrainingGoal | null {
  return typeof value === "string" && (TRAINING_GOALS as readonly string[]).includes(value)
    ? (value as TrainingGoal)
    : null
}

export function styleForTrainingGoal(goal: TrainingGoal): TrainingStyle {
  return TRAINING_GOAL_DEFINITIONS[goal].style
}

/** The goal a profile's existing style implies, for prefilling returning users. */
export function trainingGoalForStyle(style: TrainingStyle): TrainingGoal {
  if (style === "strength") return "strength"
  if (style === "general") return "health"
  return "hypertrophy"
}

/**
 * Style to save for a goal. A profile already on a style that serves the goal keeps
 * it (Classic is a muscle-building style too), so confirming the wizard never
 * quietly swaps a style the user picked by hand.
 */
export function resolveStyleForGoal(goal: TrainingGoal, currentStyle: TrainingStyle): TrainingStyle {
  return trainingGoalForStyle(currentStyle) === goal ? currentStyle : styleForTrainingGoal(goal)
}

/* ─── frequency ──────────────────────────────────────────── */

export const TRAINING_DAYS_MIN = 2
export const TRAINING_DAYS_MAX = 6
export const DEFAULT_TRAINING_DAYS = 4

export function clampTrainingDays(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return DEFAULT_TRAINING_DAYS
  return Math.max(TRAINING_DAYS_MIN, Math.min(TRAINING_DAYS_MAX, n))
}

/** Which weekdays (0 = Monday) to train on, spread so rest days fall between sessions. */
const WEEK_PATTERNS: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
}

export function trainingWeekdays(daysPerWeek: number): number[] {
  return WEEK_PATTERNS[clampTrainingDays(daysPerWeek)]!
}

/* ─── split recommendation ───────────────────────────────── */

/**
 * The split that fits a frequency. Rule of thumb behind it: train each muscle about
 * twice a week, and never spread a week so thin that a muscle waits more than seven days.
 */
export function recommendSplit(daysPerWeek: number, goal: TrainingGoal): TrainingSplit {
  const days = clampTrainingDays(daysPerWeek)
  if (days <= 3) return "full_body"
  if (days === 4) return "upper_lower"
  if (days === 5) return goal === "hypertrophy" ? "push_pull_legs" : "upper_lower"
  return goal === "health" ? "upper_lower" : "push_pull_legs"
}

/** Sessions per week that land on each focus when the split's rotation is run in order. */
export function focusFrequency(split: TrainingSplit, daysPerWeek: number): number {
  const focuses = TRAINING_SPLIT_DEFINITIONS[split].focuses.length
  return clampTrainingDays(daysPerWeek) / focuses
}

/** What the frequency is counted over: a calendar week, or one trip through a work rotation. */
export type TrainingPeriod = "week" | "rotation"

export type SplitFit = "recommended" | "good" | "stretch"

export type SplitOption = {
  split: TrainingSplit
  fit: SplitFit
  /** One line on how this split plays out at the chosen frequency. */
  note: string
}

function frequencyNote(split: TrainingSplit, daysPerWeek: number, period: TrainingPeriod): string {
  // Every split trains a muscle once per trip through its own focuses.
  const perWeek = focusFrequency(split, daysPerWeek)
  if (perWeek >= 1) {
    const rounded = Math.round(perWeek * 10) / 10
    const times = Number.isInteger(rounded) ? `${rounded}×` : `about ${rounded}×`
    return `Each muscle ${times} a ${period}`
  }
  // A rotation's length varies by profile, so only a week can be turned into days.
  return period === "week"
    ? `Each muscle once every ${Math.round(7 / perWeek)} days`
    : "Each muscle less than once a rotation"
}

/** Every split, recommended one first, each rated for the chosen frequency. */
export function rankSplits(
  daysPerWeek: number,
  goal: TrainingGoal,
  period: TrainingPeriod = "week",
): SplitOption[] {
  const days = clampTrainingDays(daysPerWeek)
  const recommended = recommendSplit(days, goal)
  const options = TRAINING_SPLITS.map((split): SplitOption => {
    const perWeek = focusFrequency(split, days)
    const fit: SplitFit =
      split === recommended ? "recommended" : perWeek >= 1 && perWeek <= 3 ? "good" : "stretch"
    return { split, fit, note: frequencyNote(split, days, period) }
  })
  const order: Record<SplitFit, number> = { recommended: 0, good: 1, stretch: 2 }
  return options.sort((a, b) => order[a.fit] - order[b.fit])
}

/** Why the recommended split is the pick, in one sentence. */
export function splitReason(
  split: TrainingSplit,
  daysPerWeek: number,
  period: TrainingPeriod = "week",
): string {
  const days = clampTrainingDays(daysPerWeek)
  switch (split) {
    case "full_body":
      return `With ${days} days, training everything each session is the only way to hit each muscle more than once a ${period}.`
    case "upper_lower":
      return days === 4
        ? "Four days splits cleanly into two upper and two lower sessions, so every muscle gets worked twice."
        : `${days} days of upper and lower works every muscle at least twice a ${period}, with room to recover.`
    case "push_pull_legs":
      return days === 6
        ? `Six days runs push, pull, legs twice through: every muscle twice a ${period}, with focused sessions.`
        : `Five days gives push, pull and legs their own sessions, with two of them repeated each ${period}.`
    case "bro_split":
      return `One muscle group per day, with a full ${period} of recovery before it comes around again.`
  }
}

const FOCUS_SHORT_LABEL: Record<string, string> = {
  push: "Push",
  pull: "Pull",
  legs: "Legs",
  upper: "Upper",
  lower: "Lower",
  full_body: "Full",
  chest: "Chest",
  back: "Back",
  shoulders_arms: "Arms",
}

export type WeekDayPlan = {
  /** One-letter weekday, Monday first. */
  day: string
  /** Short focus label, or null on a rest day. */
  focus: string | null
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const

/** The split's sessions in the order they are trained, numbered, with no rest days between. */
export function sampleSessions(split: TrainingSplit, daysPerWeek: number): WeekDayPlan[] {
  const focuses = TRAINING_SPLIT_DEFINITIONS[split].focuses
  return Array.from({ length: clampTrainingDays(daysPerWeek) }, (_, session) => {
    const focus = focuses[session % focuses.length]!
    return { day: String(session + 1), focus: FOCUS_SHORT_LABEL[focus.id] ?? focus.label }
  })
}

/** A sample week: the split's rotation laid over the training days. */
export function sampleWeek(split: TrainingSplit, daysPerWeek: number): WeekDayPlan[] {
  const focuses = TRAINING_SPLIT_DEFINITIONS[split].focuses
  const trainOn = trainingWeekdays(daysPerWeek)
  return WEEKDAY_LETTERS.map((day, index) => {
    const session = trainOn.indexOf(index)
    if (session < 0) return { day, focus: null }
    const focus = focuses[session % focuses.length]!
    return { day, focus: FOCUS_SHORT_LABEL[focus.id] ?? focus.label }
  })
}
