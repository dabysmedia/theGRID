import { describe, expect, it } from "vitest"
import {
  applyMacroEdit,
  birthDateForAge,
  calorieTarget,
  caloriesFromMacros,
  cmToFeetInches,
  formulaMaintenance,
  isMeasuredMaintenanceUsable,
  macroBasisWeightLb,
  macroCalorieShares,
  mifflinStJeorBmr,
  recommendMacros,
  suggestActivityLevel,
  validateMacroTargets,
} from "@/lib/onboarding/nutrition"
import {
  clampTrainingDays,
  rankSplits,
  recommendSplit,
  resolveStyleForGoal,
  sampleSessions,
  sampleWeek,
  trainingWeekdays,
} from "@/lib/onboarding/training"
import type { OnboardingPrefill } from "@/lib/onboarding/types"
import {
  buildSubmission,
  derivePlan,
  firstIncompleteStep,
  initialDraft,
  isStepComplete,
  restoreDraft,
  selectedSplit,
  type WizardDraft,
} from "@/lib/onboarding/wizard"
import { TRAINING_SPLITS } from "@/lib/workouts/training-split"

const male180 = { sex: "male", weightLb: 180, heightCm: 180, ageYears: 30 } as const

function prefill(overrides: Partial<OnboardingPrefill> = {}): OnboardingPrefill {
  return {
    name: "Sam",
    completedAt: null,
    returning: false,
    calorieGoalMode: null,
    suggestedCalorieGoalMode: "maintain",
    weightUnit: "lbs",
    weight: null,
    sex: null,
    heightCm: null,
    ageYears: null,
    activityLevel: null,
    avgDailySteps: null,
    measured: null,
    targets: { calories: null, protein: null, carbs: null, fat: null },
    trainingGoal: null,
    trainingStyle: "science_based",
    trainingSplit: "push_pull_legs",
    trainingDays: 4,
    workCycleEnabled: false,
    wearables: {
      googleHealth: { configured: true, connected: false, account: null },
      garmin: { connected: false },
      others: [],
    },
    ...overrides,
  }
}

/** A draft with every question answered: a 180 lb, 180 cm, 30-year-old man on a cut. */
function answered(overrides: Partial<WizardDraft> = {}): WizardDraft {
  return {
    ...initialDraft(prefill()),
    mode: "cut",
    weight: 180,
    sex: "male",
    ageYears: 30,
    heightCm: 180,
    activity: "moderate",
    trainingGoal: "hypertrophy",
    ...overrides,
  }
}

describe("maintenance calories", () => {
  it("computes Mifflin-St Jeor resting metabolism", () => {
    expect(mifflinStJeorBmr(male180)).toBeCloseTo(1796.5, 0)
    // The female constant sits 166 kcal below the male one.
    expect(mifflinStJeorBmr({ ...male180, sex: "female" })).toBeCloseTo(1630.5, 0)
  })

  it("scales by activity and rounds to the nearest 10", () => {
    expect(formulaMaintenance(male180, "sedentary")).toBe(2160)
    expect(formulaMaintenance(male180, "moderate")).toBe(2780)
  })

  it("reads an activity level off average steps, never claiming athlete", () => {
    expect(suggestActivityLevel(null)).toBeNull()
    expect(suggestActivityLevel(0)).toBeNull()
    expect(suggestActivityLevel(4000)).toBe("sedentary")
    expect(suggestActivityLevel(6000)).toBe("light")
    expect(suggestActivityLevel(9000)).toBe("moderate")
    expect(suggestActivityLevel(25000)).toBe("very")
  })

  it("trusts measured maintenance only when confident and plausible", () => {
    const measured = { kcal: 2600, confidence: "high", completeDays: 24, windowDays: 30 } as const
    expect(isMeasuredMaintenanceUsable(measured, 2780)).toBe(true)
    expect(isMeasuredMaintenanceUsable({ ...measured, confidence: "low" }, 2780)).toBe(false)
    // Under-logged food reads as an impossibly low burn.
    expect(isMeasuredMaintenanceUsable({ ...measured, kcal: 1500 }, 2780)).toBe(false)
    expect(isMeasuredMaintenanceUsable({ ...measured, kcal: 4500 }, 2780)).toBe(false)
    expect(isMeasuredMaintenanceUsable(null, 2780)).toBe(false)
  })
})

describe("calorie target", () => {
  it("holds maintenance when maintaining", () => {
    expect(
      calorieTarget({ maintenanceKcal: 2784, mode: "maintain", pace: "fast", weightLb: 180, sex: "male" }),
    ).toEqual({ kcal: 2780, deltaKcal: 0, lbPerWeek: 0, limited: false })
  })

  it("sets a cut from the weekly pace", () => {
    // 0.5% of 180 lb = 0.9 lb/week = 450 kcal/day.
    expect(
      calorieTarget({ maintenanceKcal: 2780, mode: "cut", pace: "steady", weightLb: 180, sex: "male" }),
    ).toEqual({ kcal: 2330, deltaKcal: -450, lbPerWeek: -0.9, limited: false })
  })

  it("sets a bulk from the weekly pace", () => {
    // 0.25% of 200 lb = 0.5 lb/week = 250 kcal/day.
    expect(
      calorieTarget({ maintenanceKcal: 2800, mode: "bulk", pace: "steady", weightLb: 200, sex: "male" }),
    ).toEqual({ kcal: 3050, deltaKcal: 250, lbPerWeek: 0.5, limited: false })
  })

  it("softens a cut that would breach the floor or the deficit cap", () => {
    const target = calorieTarget({
      maintenanceKcal: 1600,
      mode: "cut",
      pace: "fast",
      weightLb: 130,
      sex: "female",
    })
    expect(target.kcal).toBe(1200)
    expect(target.limited).toBe(true)
  })

  it("never turns a cut into a surplus when maintenance is under the floor", () => {
    const target = calorieTarget({
      maintenanceKcal: 1100,
      mode: "cut",
      pace: "steady",
      weightLb: 95,
      sex: "female",
    })
    expect(target.kcal).toBe(1100)
    expect(target.deltaKcal).toBe(0)
  })
})

describe("macro split", () => {
  it("doses protein by bodyweight, fat by share, and gives carbs the rest", () => {
    const macros = recommendMacros({ calories: 2330, weightLb: 180, heightCm: 180, mode: "cut" })
    expect(macros).toEqual({ calories: 2330, protein: 180, carbs: 245, fat: 70 })
    expect(caloriesFromMacros(macros)).toBe(2330)
  })

  it("uses less protein off a cut", () => {
    expect(recommendMacros({ calories: 2780, weightLb: 180, heightCm: 180, mode: "maintain" }).protein).toBe(145)
  })

  it("caps the bodyweight protein is dosed against", () => {
    expect(macroBasisWeightLb(180, 180)).toBe(180)
    expect(macroBasisWeightLb(300, 170)).toBeCloseTo(175.2, 0)
    expect(recommendMacros({ calories: 2600, weightLb: 300, heightCm: 170, mode: "cut" }).protein).toBe(175)
  })

  it("never recommends more macros than the calorie target holds", () => {
    const macros = recommendMacros({ calories: 800, weightLb: 250, mode: "cut" })
    expect(macros).toEqual({ calories: 800, protein: 200, carbs: 0, fat: 0 })
    for (const calories of [900, 1200, 1500, 2000, 3500]) {
      for (const weightLb of [100, 180, 320]) {
        const m = recommendMacros({ calories, weightLb, heightCm: 175, mode: "cut" })
        expect(caloriesFromMacros(m)).toBeLessThanOrEqual(calories + 2)
        expect(Math.min(m.protein, m.carbs, m.fat)).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it("moves carbs when calories are edited and calories when a macro is edited", () => {
    const start = { calories: 2330, protein: 180, carbs: 245, fat: 70 }
    expect(applyMacroEdit(start, { field: "calories", value: 2530 })).toEqual({ ...start, calories: 2530, carbs: 295 })
    expect(applyMacroEdit(start, { field: "protein", value: 200 })).toEqual({ ...start, protein: 200, calories: 2410 })
    expect(applyMacroEdit(start, { field: "fat", value: 60 })).toEqual({ ...start, fat: 60, calories: 2240 })
  })

  it("will not set calories below what protein and fat already supply", () => {
    const start = { calories: 2330, protein: 180, carbs: 245, fat: 70 }
    expect(applyMacroEdit(start, { field: "calories", value: 1000 })).toEqual({ ...start, calories: 1350, carbs: 0 })
  })

  it("reports each macro's share of calories", () => {
    const shares = macroCalorieShares({ calories: 2330, protein: 180, carbs: 245, fat: 70 })
    expect(shares.protein + shares.carbs + shares.fat).toBeCloseTo(1, 6)
    expect(shares.protein).toBeCloseTo(720 / 2330, 4)
    expect(macroCalorieShares({ calories: 0, protein: 0, carbs: 0, fat: 0 })).toEqual({ protein: 0, carbs: 0, fat: 0 })
  })

  it("rejects targets outside the accepted range", () => {
    expect(validateMacroTargets({ calories: 2330, protein: 180, carbs: 245, fat: 70 })).toBeNull()
    expect(validateMacroTargets({ calories: 500, protein: 100, carbs: 0, fat: 10 })).toMatch(/Calories/)
    expect(validateMacroTargets({ calories: 2000, protein: 700, carbs: 0, fat: 10 })).toMatch(/Protein/)
    expect(validateMacroTargets({ calories: Number.NaN, protein: 100, carbs: 0, fat: 10 })).toMatch(/Calories/)
  })
})

describe("age and height helpers", () => {
  it("turns an age into a birth date", () => {
    expect(birthDateForAge(30, "2026-12-12")).toBe("1996-12-12")
    expect(birthDateForAge(30, "2024-02-29")).toBe("1994-02-28")
  })

  it("converts centimetres to feet and inches", () => {
    expect(cmToFeetInches(175.26)).toEqual({ feet: 5, inches: 9 })
    expect(cmToFeetInches(182.88)).toEqual({ feet: 6, inches: 0 })
  })
})

describe("training plan", () => {
  it("clamps training days to 2–6", () => {
    expect(clampTrainingDays(1)).toBe(2)
    expect(clampTrainingDays(9)).toBe(6)
    expect(clampTrainingDays("x")).toBe(4)
  })

  it("recommends a split for the frequency and goal", () => {
    expect(recommendSplit(2, "strength")).toBe("full_body")
    expect(recommendSplit(3, "hypertrophy")).toBe("full_body")
    expect(recommendSplit(4, "hypertrophy")).toBe("upper_lower")
    expect(recommendSplit(5, "hypertrophy")).toBe("push_pull_legs")
    expect(recommendSplit(5, "strength")).toBe("upper_lower")
    expect(recommendSplit(6, "strength")).toBe("push_pull_legs")
    expect(recommendSplit(6, "health")).toBe("upper_lower")
  })

  it("lists every split once with the recommended one first", () => {
    for (let days = 2; days <= 6; days++) {
      const options = rankSplits(days, "hypertrophy")
      expect(options.map((o) => o.split).sort()).toEqual([...TRAINING_SPLITS].sort())
      expect(options[0]).toMatchObject({ split: recommendSplit(days, "hypertrophy"), fit: "recommended" })
      expect(options.filter((o) => o.fit === "recommended")).toHaveLength(1)
    }
  })

  it("lays a sample week over exactly the training days", () => {
    for (const split of TRAINING_SPLITS) {
      for (let days = 2; days <= 6; days++) {
        const week = sampleWeek(split, days)
        expect(week).toHaveLength(7)
        expect(week.filter((d) => d.focus != null)).toHaveLength(days)
        expect(trainingWeekdays(days)).toHaveLength(days)
      }
    }
    expect(sampleWeek("upper_lower", 4).map((d) => d.focus)).toEqual([
      "Upper",
      "Lower",
      null,
      "Upper",
      "Lower",
      null,
      null,
    ])
  })

  it("words frequency for a work rotation without assuming a seven-day week", () => {
    expect(rankSplits(4, "hypertrophy")[0]?.note).toBe("Each muscle 2× a week")
    expect(rankSplits(4, "hypertrophy", "rotation")[0]?.note).toBe("Each muscle 2× a rotation")
    const bro = (period?: "week" | "rotation") =>
      rankSplits(2, "hypertrophy", period).find((o) => o.split === "bro_split")
    expect(bro()).toMatchObject({ fit: "stretch" })
    expect(bro()?.note).toMatch(/^Each muscle once every \d+ days$/)
    expect(bro("rotation")?.note).toBe("Each muscle less than once a rotation")
  })

  it("lists a rotation's sessions in order with no rest days", () => {
    expect(sampleSessions("upper_lower", 5)).toEqual([
      { day: "1", focus: "Upper" },
      { day: "2", focus: "Lower" },
      { day: "3", focus: "Upper" },
      { day: "4", focus: "Lower" },
      { day: "5", focus: "Upper" },
    ])
  })

  it("keeps a hand-picked style that already serves the goal", () => {
    expect(resolveStyleForGoal("hypertrophy", "classic")).toBe("classic")
    expect(resolveStyleForGoal("hypertrophy", "strength")).toBe("science_based")
    expect(resolveStyleForGoal("strength", "classic")).toBe("strength")
    expect(resolveStyleForGoal("health", "science_based")).toBe("general")
    expect(resolveStyleForGoal("health", "general")).toBe("general")
  })
})

describe("wizard draft", () => {
  it("starts a new profile with nothing answered", () => {
    const draft = initialDraft(prefill())
    expect(draft).toMatchObject({
      step: "welcome",
      mode: null,
      weight: 170,
      sex: null,
      activity: null,
      trainingGoal: null,
      trainingDays: 4,
    })
    expect(firstIncompleteStep(draft, prefill())).toBe("phase")
  })

  it("prefills an existing profile from what it already has", () => {
    const existing = prefill({
      returning: true,
      suggestedCalorieGoalMode: "cut",
      weight: { value: 182.4, date: "2026-12-10" },
      avgDailySteps: 9000,
      trainingStyle: "classic",
      trainingDays: 5,
    })
    expect(initialDraft(existing)).toMatchObject({
      mode: "cut",
      weight: 182.4,
      activity: "moderate",
      trainingGoal: "hypertrophy",
      trainingDays: 5,
    })
    // Sex is never guessed, so that is where a returning profile first has to answer.
    expect(firstIncompleteStep(initialDraft(existing), existing)).toBe("body")
  })

  it("starts kg profiles from a kg default", () => {
    expect(initialDraft(prefill({ weightUnit: "kg" })).weight).toBe(77)
  })

  it("has no plan until phase, sex and activity are answered", () => {
    expect(derivePlan(answered({ mode: null }), prefill())).toBeNull()
    expect(derivePlan(answered({ sex: null }), prefill())).toBeNull()
    expect(derivePlan(answered({ activity: null }), prefill())).toBeNull()
  })

  it("derives the plan from the formula when there is no measured figure", () => {
    const plan = derivePlan(answered(), prefill())
    expect(plan).toMatchObject({
      source: "formula",
      maintenanceKcal: 2780,
      measured: null,
      edited: false,
      targets: { calories: 2330, protein: 180, carbs: 245, fat: 70 },
    })
  })

  it("leads with measured maintenance when it is trustworthy, unless the user picks the formula", () => {
    const withData = prefill({
      measured: { kcal: 2604, confidence: "high", completeDays: 25, windowDays: 30 },
    })
    expect(derivePlan(answered(), withData)).toMatchObject({ source: "measured", maintenanceKcal: 2600 })
    expect(derivePlan(answered({ maintenanceSource: "formula" }), withData)).toMatchObject({
      source: "formula",
      maintenanceKcal: 2780,
    })
    const weak = prefill({ measured: { kcal: 2604, confidence: "low", completeDays: 6, windowDays: 30 } })
    expect(derivePlan(answered(), weak)).toMatchObject({ source: "formula", measured: null })
  })

  it("converts a kg weigh-in before doing the math", () => {
    const plan = derivePlan(answered({ weight: 81.65 }), prefill({ weightUnit: "kg" }))
    expect(plan?.weightLb).toBeCloseTo(180, 0)
    expect(plan?.maintenanceKcal).toBe(2780)
  })

  it("saves the user's edits over the recommendation", () => {
    const custom = { calories: 2400, protein: 190, carbs: 250, fat: 71 }
    const plan = derivePlan(answered({ customTargets: custom }), prefill())
    expect(plan).toMatchObject({ edited: true, targets: custom })
    expect(plan?.recommended.calories).toBe(2330)
  })

  it("blocks the plan step on targets outside the accepted range", () => {
    expect(isStepComplete("plan", answered(), prefill())).toBe(true)
    const tooLow = { calories: 500, protein: 100, carbs: 0, fat: 10 }
    expect(isStepComplete("plan", answered({ customTargets: tooLow }), prefill())).toBe(false)
  })

  it("follows the split recommendation until the user picks one", () => {
    expect(selectedSplit(answered({ trainingDays: 3 }))).toBe("full_body")
    expect(selectedSplit(answered({ trainingDays: 6 }))).toBe("push_pull_legs")
    expect(selectedSplit(answered({ trainingDays: 6, split: "bro_split" }))).toBe("bro_split")
  })

  it("builds the payload only once every answer is in", () => {
    expect(buildSubmission(answered({ trainingGoal: null }), prefill(), "2026-12-12")).toBeNull()
    expect(buildSubmission(answered({ trainingDays: 5 }), prefill(), "2026-12-12")).toEqual({
      today: "2026-12-12",
      calorieGoalMode: "cut",
      weight: 180,
      sex: "male",
      heightCm: 180,
      ageYears: 30,
      activityLevel: "moderate",
      targets: { calories: 2330, protein: 180, carbs: 245, fat: 70 },
      trainingGoal: "hypertrophy",
      trainingDays: 5,
      trainingSplit: "push_pull_legs",
    })
    // Height from the inch ruler is stored to one decimal.
    expect(buildSubmission(answered({ heightCm: 175.26 }), prefill(), "2026-12-12")?.heightCm).toBe(175.3)
  })

  it("restores a stored draft and ignores anything malformed", () => {
    const base = initialDraft(prefill())
    expect(restoreDraft(base, null)).toBe(base)
    expect(restoreDraft(base, "nope")).toBe(base)
    expect(restoreDraft(base, { step: "done" })).toBe(base)
    expect(restoreDraft(base, { step: "elsewhere" })).toBe(base)

    const restored = restoreDraft(base, {
      step: "devices",
      mode: "bulk",
      weight: 201.5,
      sex: "female",
      ageYears: 400,
      heightCm: 165,
      activity: "light",
      pace: "warp",
      trainingDays: 12,
      split: "made_up",
      customTargets: { calories: 2500, protein: 150, carbs: "lots", fat: 80 },
      planRevealed: true,
    })
    expect(restored).toMatchObject({
      step: "devices",
      mode: "bulk",
      weight: 201.5,
      sex: "female",
      ageYears: base.ageYears,
      heightCm: 165,
      activity: "light",
      pace: "steady",
      trainingDays: 6,
      split: null,
      customTargets: null,
      planRevealed: true,
    })
  })
})
