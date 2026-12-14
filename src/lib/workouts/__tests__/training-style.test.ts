import { describe, expect, it } from "vitest"
import {
  buildExerciseProfile,
  calculateNextSetRecommendation,
  type PoExercise,
  type PoSession,
} from "../progressive-overload"
import {
  normalizeTrainingStyle,
  progressionOverridesForStyle,
  TRAINING_STYLE_DEFINITIONS,
} from "../training-style"

const currentExercise: PoExercise = {
  id: "current-exercise",
  name: "Barbell Bench Press",
  category: "Free weights",
  sets: [
    {
      id: "current-set",
      setNumber: 1,
      weight: null,
      reps: null,
      type: "working",
      completed: false,
    },
  ],
}

/** A finished session of working sets at 225 lb, two reps in reserve. */
function fiveByFive(reps: number[]): PoSession {
  return {
    id: "previous-session",
    date: "2026-07-20",
    startedAt: "2026-07-20T12:00:00.000Z",
    finishedAt: "2026-07-20T13:00:00.000Z",
    status: "completed",
    exercises: JSON.stringify([
      {
        ...currentExercise,
        id: "previous-exercise",
        sets: reps.map((count, index) => ({
          id: `previous-${index + 1}`,
          setNumber: index + 1,
          weight: 225,
          reps: count,
          type: "working",
          completed: true,
          rir: 2,
        })),
      },
    ]),
  }
}

describe("training style", () => {
  it("defaults missing and unknown profile values to Science-Based", () => {
    expect(normalizeTrainingStyle(undefined)).toBe("science_based")
    expect(normalizeTrainingStyle("unknown")).toBe("science_based")
    expect(normalizeTrainingStyle("classic")).toBe("classic")
  })

  it("leaves the Science-Based exercise profile unchanged", () => {
    const profile = buildExerciseProfile(
      currentExercise.name,
      currentExercise.category,
      progressionOverridesForStyle("science_based"),
    )
    expect(profile).toMatchObject({
      repMin: 8,
      repMax: 12,
      targetRir: 2,
      calibrationRir: 3,
      maxWorkingSets: 5,
      allowExtraSets: true,
    })
  })

  it("uses two hard sets and near-failure defaults in Classic", () => {
    const overrides = progressionOverridesForStyle("classic")
    const profile = buildExerciseProfile(
      currentExercise.name,
      currentExercise.category,
      overrides,
    )
    expect(TRAINING_STYLE_DEFINITIONS.classic.workingSetTarget).toBe(2)
    expect(profile).toMatchObject({
      repMin: 6,
      repMax: 10,
      targetRir: 1,
      calibrationRir: 2,
      maxWorkingSets: 2,
      allowExtraSets: false,
    })
  })

  it("keeps first-exposure calibration conservative in Classic", () => {
    const rec = calculateNextSetRecommendation({
      exercise: currentExercise,
      sessions: [],
      overrides: progressionOverridesForStyle("classic"),
    })
    expect(rec).toMatchObject({ repMin: 6, repMax: 10, targetRir: 2 })
  })

  it("uses the Classic 1 RIR target once exercise history exists", () => {
    const history: PoSession[] = [
      {
        id: "previous-session",
        date: "2026-07-20",
        startedAt: "2026-07-20T12:00:00.000Z",
        finishedAt: "2026-07-20T13:00:00.000Z",
        status: "completed",
        exercises: JSON.stringify([
          {
            ...currentExercise,
            id: "previous-exercise",
            sets: [
              {
                id: "previous-1",
                setNumber: 1,
                weight: 185,
                reps: 8,
                type: "working",
                completed: true,
                rir: 1,
              },
              {
                id: "previous-2",
                setNumber: 2,
                weight: 185,
                reps: 7,
                type: "working",
                completed: true,
                rir: 1,
              },
            ],
          },
        ]),
      },
    ]
    const rec = calculateNextSetRecommendation({
      exercise: currentExercise,
      sessions: history,
      overrides: progressionOverridesForStyle("classic"),
    })
    expect(rec.targetRir).toBe(1)
    expect(rec.repMin).toBe(6)
    expect(rec.repMax).toBe(10)
  })

  it("accepts the strength and general styles", () => {
    expect(normalizeTrainingStyle("strength")).toBe("strength")
    expect(normalizeTrainingStyle("general")).toBe("general")
  })

  it("prescribes five sets of five in Strength", () => {
    const profile = buildExerciseProfile(
      currentExercise.name,
      currentExercise.category,
      progressionOverridesForStyle("strength"),
    )
    expect(TRAINING_STYLE_DEFINITIONS.strength.workingSetTarget).toBe(5)
    expect(profile).toMatchObject({
      repMin: 5,
      repMax: 5,
      targetRir: 2,
      maxWorkingSets: 5,
      allowExtraSets: false,
    })
  })

  it("prescribes three easier sets in General fitness", () => {
    const profile = buildExerciseProfile(
      currentExercise.name,
      currentExercise.category,
      progressionOverridesForStyle("general"),
    )
    expect(TRAINING_STYLE_DEFINITIONS.general.workingSetTarget).toBe(3)
    expect(profile).toMatchObject({
      repMin: 10,
      repMax: 15,
      targetRir: 3,
      maxWorkingSets: 3,
      allowExtraSets: false,
    })
  })

  it("adds weight in Strength once all five sets of five land", () => {
    const rec = calculateNextSetRecommendation({
      exercise: currentExercise,
      sessions: [fiveByFive([5, 5, 5, 5, 5])],
      overrides: progressionOverridesForStyle("strength"),
    })
    expect(rec).toMatchObject({ repMin: 5, repMax: 5 })
    expect(rec.loadLb).toBeGreaterThan(225)
  })

  it("holds the weight in Strength while sets of five are still being missed", () => {
    const rec = calculateNextSetRecommendation({
      exercise: currentExercise,
      sessions: [fiveByFive([5, 5, 4, 4, 3])],
      overrides: progressionOverridesForStyle("strength"),
    })
    expect(rec).toMatchObject({ repMin: 5, repMax: 5 })
    expect(rec.loadLb).toBe(225)
  })

  it("lets explicit per-movement choices override the global style", () => {
    expect(
      progressionOverridesForStyle("classic", { repMin: 8, repMax: 12, targetRir: 2 }),
    ).toMatchObject({
      repMin: 8,
      repMax: 12,
      targetRir: 2,
      maxWorkingSets: 2,
      allowExtraSets: false,
    })
  })
})
