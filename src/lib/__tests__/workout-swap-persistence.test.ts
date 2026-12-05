import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import {
  applySlotSubstitutesToPlan,
  preferredSubstituteFor,
  swapSessionExercise,
} from "@/lib/workouts/slot-substitution"
import { findTemplateForPlannedWorkout } from "@/lib/workouts/planned-workout-match"
import { previousFocusWorkoutExercises } from "@/lib/workouts/free-form-recommender"

/* In-memory stand-in for the two tables the session route touches. */
type Row = Record<string, unknown> & { id: string }
const db = { sessions: new Map<string, Row>(), templates: new Map<string, Row>() }

vi.mock("@/lib/current-user", () => ({
  resolveUserId: async () => "carlos",
  UserError: class UserError extends Error {
    status = 401
  },
}))

vi.mock("@/lib/prisma", () => {
  const workoutSession = {
    findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
      const row = db.sessions.get(where.id)
      return row && row.userId === where.userId ? { ...row } : null
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const next = { ...db.sessions.get(where.id)!, ...data }
      db.sessions.set(where.id, next)
      return { ...next }
    },
    updateMany: async () => ({ count: 0 }),
  }
  const client = {
    workoutSession,
    workoutTemplate: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        [...db.templates.values()].filter((t) => t.userId === where.userId),
    },
    user: { findUnique: async () => ({ timeZone: "America/New_York" }) },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(client),
  }
  return { prisma: client }
})

const { PUT } = await import("@/app/api/workout-sessions/[id]/route")

async function put(id: string, body: unknown) {
  const req = new NextRequest(new URL(`/api/workout-sessions/${id}`, "http://localhost"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const res = await PUT(req, { params: Promise.resolve({ id }) })
  expect(res.status).toBe(200)
  return (await res.json()) as Row & { exercises: string; status: string }
}

type LiveSet = { id: string; setNumber: number; weight: number | null; reps: number | null; type: string; completed: boolean }
type LiveExercise = {
  id: string
  name: string
  sets: LiveSet[]
  templateExerciseId?: string
  originalName?: string
  primaryMuscles?: unknown
}

const lats = [{ name: "Lats", color: "", code: "" }]
const backRoutineSlots = [
  {
    id: "slot-kneel",
    name: "Kneeling Unilateral Lat Pulldown",
    notes: "",
    primaryMuscles: lats,
    machineId: null,
    machineName: null,
    setRows: [
      { id: "r1", weight: "", reps: "8-12" },
      { id: "r2", weight: "", reps: "8-12" },
    ],
  },
  {
    id: "slot-row",
    name: "Seated Cable Row",
    notes: "",
    primaryMuscles: lats,
    setRows: [{ id: "r3", weight: "", reps: "10" }],
  },
]

function schedulePlan(id: string, date: string) {
  // POST /api/workout-plans copies the routine's exercises verbatim.
  const routine = db.templates.get("back")!
  db.sessions.set(id, {
    id,
    userId: "carlos",
    name: "Back",
    status: "planned",
    date: new Date(`${date}T12:00:00Z`),
    startedAt: new Date(`${date}T12:00:00Z`),
    finishedAt: null,
    exercises: routine.exercises as string,
  })
}

let counter = 0
const nextId = () => `id-${++counter}`

beforeEach(() => {
  db.sessions.clear()
  db.templates.clear()
  counter = 0
  db.templates.set("back", {
    id: "back",
    userId: "carlos",
    name: "Back",
    exercises: JSON.stringify(backRoutineSlots),
  })
})

describe("live workout swap → finish → saved record", () => {
  it("saves the swapped exercise with its sets, and the next scheduled session starts on it", async () => {
    schedulePlan("plan-1", "2026-12-04")

    // Start the scheduled Back plan from the hub.
    const started = await put("plan-1", {
      status: "active",
      startedAt: new Date().toISOString(),
      supersedeActive: true,
    })
    const live = JSON.parse(started.exercises) as LiveExercise[]
    expect(live.map((e) => e.name)).toEqual(["Kneeling Unilateral Lat Pulldown", "Seated Cable Row"])
    // Each live exercise knows its routine slot, so a swap can be remembered on it.
    expect(live[0]).toMatchObject({
      templateExerciseId: "slot-kneel",
      originalName: "Kneeling Unilateral Lat Pulldown",
    })

    // Mid-session swap, exactly as the live screen does it.
    const swapped = swapSessionExercise(
      live,
      live[0].id,
      { name: "Lat Pulldown", primaryMuscles: lats, secondaryMuscles: [], category: "Machine" },
      { newId: nextId(), makeSetId: nextId },
    )
    expect(swapped[0].sets).toHaveLength(2)

    // Log the sets on the swapped exercise.
    const logged = swapped.map((ex, i) =>
      i !== 0
        ? ex
        : {
            ...ex,
            sets: ex.sets.map((s) => ({ ...s, weight: 155, reps: 9, completed: true })),
          },
    )
    // Debounced autosave, then Finish.
    await put("plan-1", { exercises: logged })
    const finished = await put("plan-1", {
      status: "completed",
      finishedAt: new Date().toISOString(),
      duration: 52,
      exercises: logged,
      bodyWeightLb: null,
    })

    expect(finished.status).toBe("completed")
    const saved = JSON.parse(db.sessions.get("plan-1")!.exercises as string) as LiveExercise[]
    expect(saved.map((e) => e.name)).toEqual(["Lat Pulldown", "Seated Cable Row"])
    expect(saved.some((e) => e.name === "Kneeling Unilateral Lat Pulldown")).toBe(false)
    expect(saved[0].originalName).toBe("Kneeling Unilateral Lat Pulldown")
    expect(saved[0].templateExerciseId).toBe("slot-kneel")
    expect(saved[0].sets.map((s) => [s.weight, s.reps, s.completed])).toEqual([
      [155, 9, true],
      [155, 9, true],
    ])

    // Copy-last-session for the Back focus repeats the movement actually performed.
    const repeat = previousFocusWorkoutExercises(
      [...db.sessions.values()].map((s) => ({ ...s, exercises: s.exercises })) as never,
      "Back",
      { focus: "back" },
    )
    expect(repeat?.map((e) => e.name)).toEqual(["Lat Pulldown", "Seated Cable Row"])

    // The live screen finds the routine for a plan-started session (it has no
    // routine id of its own) and records the swap on the slot.
    const routine = findTemplateForPlannedWorkout(
      { id: "plan-1", name: finished.name as string, exercises: finished.exercises },
      [...db.templates.values()] as Array<{ id: string; name: string; exercises: string }>,
    )
    expect(routine?.id).toBe("back")
    db.templates.set("back", {
      ...db.templates.get("back")!,
      exercises: JSON.stringify(
        backRoutineSlots.map((slot) =>
          slot.id === "slot-kneel"
            ? { ...slot, preferredSubstituteName: "Lat Pulldown", recentSubstitutes: ["Lat Pulldown"] }
            : slot,
        ),
      ),
    })

    // A plan scheduled before the swap still holds the routine's old snapshot;
    // starting it must not bring the original movement back.
    db.sessions.set("plan-2", {
      ...db.sessions.get("plan-1")!,
      id: "plan-2",
      status: "planned",
      finishedAt: null,
      exercises: JSON.stringify(backRoutineSlots),
    })
    const next = await put("plan-2", { status: "active", startedAt: new Date().toISOString() })
    const nextLive = JSON.parse(next.exercises) as LiveExercise[]
    expect(nextLive.map((e) => e.name)).toEqual(["Lat Pulldown", "Seated Cable Row"])
    expect(nextLive[0]).toMatchObject({
      templateExerciseId: "slot-kneel",
      originalName: "Kneeling Unilateral Lat Pulldown",
    })
  })
})

describe("applySlotSubstitutesToPlan", () => {
  const plan = [
    { id: "a", name: "Kneeling Unilateral Lat Pulldown", sets: [], machineId: "custom:Old", machineName: "Old" },
    { id: "b", name: "Seated Cable Row", sets: [] },
  ]

  it("tags every slot and leaves unswapped slots on their own movement and machine", () => {
    expect(applySlotSubstitutesToPlan(plan, "[]")).toEqual([
      { ...plan[0], templateExerciseId: "a", originalName: plan[0].name },
      { ...plan[1], templateExerciseId: "b", originalName: plan[1].name },
    ])
  })

  it("uses the plan's own remembered substitute when its routine is gone", () => {
    const out = applySlotSubstitutesToPlan([{ ...plan[0], preferredSubstituteName: "Lat Pulldown" }], null)
    expect(out[0]).toMatchObject({ name: "Lat Pulldown", machineId: null, machineName: null })
  })

  it("lets the routine's current slot override the plan snapshot", () => {
    const routine = [{ id: "a", name: plan[0].name, preferredSubstituteName: "" , recentSubstitutes: [] }]
    const out = applySlotSubstitutesToPlan([{ ...plan[0], preferredSubstituteName: "Lat Pulldown" }], routine)
    expect(out[0].name).toBe(plan[0].name)
  })

  it("leaves exercises that are already live untouched", () => {
    const live = { id: "x", name: "Lat Pulldown", originalName: "Kneeling Unilateral Lat Pulldown", sets: [] }
    expect(applySlotSubstitutesToPlan([live], [{ id: "x", preferredSubstituteName: "Other" }])).toEqual([live])
  })

  it("ignores a substitute equal to the slot itself", () => {
    expect(preferredSubstituteFor({ name: "Row", preferredSubstituteName: " row " })).toBeNull()
    expect(preferredSubstituteFor({ name: "Row", recentSubstitutes: ["Pendlay Row"] })).toBe("Pendlay Row")
  })
})
