import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"

// The setup wizard's whole pipeline against a real database: what it opens with, the answers it
// builds (with the same shared code the app uses), saving them, and what every screen reads after.
// Opt in with a freshly initialized scratch database:
//   DATABASE_PATH=/tmp/x.db npx prisma db push &&
//   ONBOARDING_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run src/lib/__tests__/onboarding.integration.test.ts
const enabled = process.env.ONBOARDING_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "plan setup: prefill, the wizard's answers, saving, and a second run",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
    const onboarding = await import("@/app/api/onboarding/route")
    const session = await import("@/app/api/users/session/route")
    const planMode = await import("@/app/api/user/plan-mode/route")
    const { buildSubmission, derivePlan, initialDraft, isStepComplete, firstIncompleteStep, selectedSplit } =
      await import("@/lib/onboarding/wizard")
    const { shouldAutoPromptSetup } = await import("@/lib/onboarding/auto-prompt")

    const cookies = new Map<string, string>()
    const cookieFor = async (id: string) => {
      if (!cookies.has(id)) cookies.set(id, USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token)
      return cookies.get(id)!
    }
    const call = async (
      handler: (req: NextRequest, ctx: never) => Promise<Response>,
      as: string,
      path: string,
      init: { method?: string; body?: unknown } = {},
    ) => {
      const req = new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method: init.method ?? "GET",
        headers: { cookie: await cookieFor(as), "Content-Type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
      const res = await handler(req, { params: Promise.resolve({}) } as never)
      return { status: res.status, json: await res.json() }
    }

    // A profile made today: new to the app, so plan setup opens on its own.
    const ana = await prisma.user.create({ data: { name: "Ana Diaz", timeZone: "UTC" } })
    const me = (await call(session.GET, ana.id, "/api/users/session")).json
    const sessionUser = me.user ?? me
    expect(shouldAutoPromptSetup(sessionUser)).toBe(true)

    // What the wizard opens with: nothing known yet.
    const first = await call(onboarding.GET, ana.id, "/api/onboarding")
    expect(first.status).toBe(200)
    const prefill = first.json
    expect(prefill).toMatchObject({ name: "Ana Diaz", completedAt: null, returning: false, weight: null, sex: null })

    // The wizard's answers, step by step, with the same rules the app's Continue button follows.
    let draft = initialDraft(prefill)
    expect(firstIncompleteStep(draft, prefill)).toBe("phase")
    draft = { ...draft, mode: "cut" }
    expect(isStepComplete("phase", draft, prefill)).toBe(true)
    draft = { ...draft, weight: prefill.weightUnit === "kg" ? 80 : 176, sex: "female", ageYears: 34, heightCm: 168 }
    expect(isStepComplete("body", draft, prefill)).toBe(true)
    draft = { ...draft, activity: draft.activity ?? "moderate", planRevealed: true }
    const plan = derivePlan(draft, prefill)!
    expect(plan.targets.calories).toBeGreaterThan(1000)
    expect(isStepComplete("plan", draft, prefill)).toBe(true)
    // An edit from the review screen: custom targets, then a new phase clears them (the app does the same).
    draft = { ...draft, customTargets: { ...plan.targets, protein: plan.targets.protein + 10 } }
    expect(derivePlan(draft, prefill)!.edited).toBe(true)
    draft = { ...draft, trainingGoal: "strength", trainingDays: 4 }
    const submission = buildSubmission(draft, prefill, "2026-12-15")!
    expect(submission).not.toBeNull()

    // A half-finished answer set is refused, not half-saved.
    expect((await call(onboarding.POST, ana.id, "/api/onboarding", { method: "POST", body: { ...submission, sex: undefined } })).status).toBe(400)
    expect((await call(onboarding.POST, ana.id, "/api/onboarding", { method: "POST", body: { ...submission, targets: { calories: 0, protein: 0, carbs: 0, fat: 0 } } })).status).toBe(400)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ana.id } })).onboardingCompletedAt).toBeNull()

    // Hold to lock in.
    const saved = await call(onboarding.POST, ana.id, "/api/onboarding", { method: "POST", body: submission })
    expect(saved.status).toBe(200)
    expect(typeof saved.json.completedAt).toBe("string")

    // The profile, the daily goals and the weigh-in every other screen reads.
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ana.id } })
    expect(user).toMatchObject({
      calorieGoalMode: "cut",
      sex: "female",
      heightCm: 168,
      trainingGoal: "strength",
      trainingSplit: selectedSplit(draft),
      workoutGoalPerCycle: 4,
    })
    expect(user.onboardingCompletedAt).not.toBeNull()
    const goals = await prisma.goal.findMany({ where: { userId: ana.id, active: true }, orderBy: { category: "asc" } })
    expect(Object.fromEntries(goals.map((g) => [g.category, g.target]))).toEqual({
      calories: submission.targets.calories,
      carbs: submission.targets.carbs,
      fat: submission.targets.fat,
      protein: submission.targets.protein,
    })
    const weighIns = await prisma.longGoalEntry.findMany({ where: { goal: { userId: ana.id, category: "bodyweight" } } })
    expect(weighIns.map((w) => w.value)).toEqual([submission.weight])

    // Set up now: it no longer opens on its own, and the session says so.
    const after = (await call(session.GET, ana.id, "/api/users/session")).json
    expect(shouldAutoPromptSetup(after.user ?? after)).toBe(false)

    // The first week's "how the hub asks" choice.
    expect((await call(planMode.PATCH, ana.id, "/api/user/plan-mode", { method: "PATCH", body: { planMode: "self" } })).json).toEqual({ planMode: "self" })

    // Plan setup again (Profile → Program → Plan setup): it opens with everything she answered.
    const again = (await call(onboarding.GET, ana.id, "/api/onboarding")).json
    expect(again).toMatchObject({
      completedAt: saved.json.completedAt,
      calorieGoalMode: "cut",
      sex: "female",
      ageYears: 34,
      heightCm: 168,
      trainingGoal: "strength",
      trainingDays: 4,
      weight: { value: submission.weight, date: "2026-12-15" },
      targets: submission.targets,
    })
    const redo = initialDraft(again)
    expect(firstIncompleteStep(redo, again)).toBeNull()

    // Saving again replaces the goals (one active row per macro), and the same weight adds no weigh-in.
    const second = buildSubmission({ ...redo, mode: "maintain", customTargets: null, activity: redo.activity ?? "moderate" }, again, "2026-12-16")!
    expect((await call(onboarding.POST, ana.id, "/api/onboarding", { method: "POST", body: second })).status).toBe(200)
    const active = await prisma.goal.findMany({ where: { userId: ana.id, active: true } })
    expect(active.map((g) => g.category).sort()).toEqual(["calories", "carbs", "fat", "protein"])
    expect(active.find((g) => g.category === "calories")!.target).toBe(second.targets.calories)
    expect(await prisma.longGoalEntry.count({ where: { goal: { userId: ana.id, category: "bodyweight" } } })).toBe(1)
  },
)
