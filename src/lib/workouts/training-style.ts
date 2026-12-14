import type { ProfileOverrides } from "@/lib/workouts/progressive-overload"

export const TRAINING_STYLES = ["science_based", "classic", "strength", "general"] as const

export type TrainingStyle = (typeof TRAINING_STYLES)[number]

export const DEFAULT_TRAINING_STYLE: TrainingStyle = "science_based"

export interface TrainingStyleDefinition {
  id: TrainingStyle
  label: string
  shortLabel: string
  description: string
  activeWorkoutCue: string
  workingSetTarget: number | null
  progressionOverrides?: ProfileOverrides
}

export const TRAINING_STYLE_DEFINITIONS: Record<TrainingStyle, TrainingStyleDefinition> = {
  science_based: {
    id: "science_based",
    label: "Science-Based",
    shortLabel: "Science-Based",
    description:
      "Adaptive double progression, the existing 8–12 rep default, and optional volume when performance supports it.",
    activeWorkoutCue: "Adaptive volume · existing progression model",
    workingSetTarget: null,
  },
  classic: {
    id: "classic",
    label: "Classic",
    shortLabel: "Classic",
    description:
      "Two hard working sets per exercise, a heavier 6–10 rep target, and near-failure effort with no suggested extra sets.",
    activeWorkoutCue: "2 hard sets / exercise · aim 1 RIR",
    workingSetTarget: 2,
    progressionOverrides: {
      repMin: 6,
      repMax: 10,
      targetRir: 1,
      calibrationRir: 2,
      maxWorkingSets: 2,
      allowExtraSets: false,
    },
  },
  strength: {
    id: "strength",
    label: "Strength 5×5",
    shortLabel: "5×5",
    description:
      "Five sets of five on a heavy load with a couple of reps in reserve. Weight goes up once all five sets land.",
    activeWorkoutCue: "5 × 5 · heavy · aim 2 RIR",
    workingSetTarget: 5,
    progressionOverrides: {
      repMin: 5,
      repMax: 5,
      targetRir: 2,
      calibrationRir: 3,
      maxWorkingSets: 5,
      allowExtraSets: false,
    },
  },
  general: {
    id: "general",
    label: "General fitness",
    shortLabel: "General",
    description:
      "Three comfortable sets of 10–15 reps per exercise, stopping well short of failure.",
    activeWorkoutCue: "3 sets · 10–15 reps · aim 3 RIR",
    workingSetTarget: 3,
    progressionOverrides: {
      repMin: 10,
      repMax: 15,
      targetRir: 3,
      calibrationRir: 3,
      maxWorkingSets: 3,
      allowExtraSets: false,
    },
  },
}

export function normalizeTrainingStyle(value: unknown): TrainingStyle {
  return (TRAINING_STYLES as readonly unknown[]).includes(value)
    ? (value as TrainingStyle)
    : DEFAULT_TRAINING_STYLE
}

/**
 * Style defaults sit below explicit per-movement overrides. That keeps a
 * user's existing movement-specific choices intact while changing the global
 * recommendation model everywhere else.
 */
export function progressionOverridesForStyle(
  style: TrainingStyle,
  exerciseOverrides?: ProfileOverrides,
): ProfileOverrides | undefined {
  const styleOverrides = TRAINING_STYLE_DEFINITIONS[style].progressionOverrides
  if (!styleOverrides) return exerciseOverrides
  return { ...styleOverrides, ...exerciseOverrides }
}

