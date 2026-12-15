import { afterAll, describe, expect, it } from "vitest"

/**
 * Opt-in, like agent-act.integration.test.ts: a week planned, missed, moved, swapped, dropped
 * and repeated, against a real database. The default `npm test` run skips it.
 * Run with WEEK_PLAN_INTEGRATION=1 and DATABASE_PATH pointed at a fresh scratch file that
 * `prisma db push` has set up.
 */
const enabled = process.env.WEEK_PLAN_INTEGRATION === "1"

const TZ = "America/New_York"
/** New York noon on a day, as a server clock would read it. */
const at = (day: string) => new Date(`${day}T17:00:00.000Z`)
const MON = "2026-12-14"

describe.skipIf(!enabled)("week planning against a database", () => {
  let prisma: typeof import("@/lib/prisma").prisma
  let server: typeof import("@/lib/week-plan-server")
  let userId = ""

  afterAll(async () => {
    if (prisma) await prisma.$disconnect()
  })

  it("plans a week, answers what was missed and repeats it the next week", { timeout: 30_000 }, async () => {
    ;({ prisma } = await import("@/lib/prisma"))
    server = await import("@/lib/week-plan-server")
    const user = await prisma.user.create({
      data: { name: "Marcel", timeZone: TZ, workoutGoalPerCycle: 3, trainingSplit: "upper_lower" },
    })
    userId = user.id
    const push = await prisma.workoutTemplate.create({
      data: { userId, name: "Push Day", exercises: JSON.stringify([{ name: "Bench Press", sets: 3 }]) },
    })

    // Monday, nothing planned: the bell asks for three.
    let inbox = await server.loadInbox(userId, at(MON))
    expect(inbox.planMode).toBe("guide")
    expect(inbox.items).toEqual([expect.objectContaining({ kind: "plan-week", unplanned: 3, period: "this week" })])

    const upper = { name: "Upper", templateId: null, focusId: "upper" }
    const lower = { name: "Lower", templateId: null, focusId: "lower" }
    const pushDay = { name: "Push Day", templateId: push.id, focusId: null }
    const slots = [
      { workouts: [upper], cardio: null },
      { workouts: [], cardio: null },
      { workouts: [pushDay], cardio: { minutes: 20, placement: "after" } },
      { workouts: [], cardio: null },
      { workouts: [lower], cardio: null },
      { workouts: [], cardio: null },
      { workouts: [], cardio: null },
    ]
    const dates = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]
    const week = await server.saveWeekPlan(
      userId,
      { periodStart: MON, days: dates.map((date, i) => ({ date, slot: slots[i] })), repeat: { slots } },
      at(MON),
    )
    expect(week.days.map((day) => day.plan.workouts.map((w) => w.name))).toEqual([
      ["Upper"], [], ["Push Day"], [], ["Lower"], [], [],
    ])
    expect(week.days[2]!.plan.cardio).toMatchObject({ minutes: 20, placement: "after" })
    expect(week.repeat?.slots[2]?.workouts[0]?.templateId).toBe(push.id)
    // The routine's exercises were copied into the plan.
    const planned = await prisma.workoutSession.findFirst({ where: { userId, name: "Push Day" } })
    expect(planned?.exercises).toContain("Bench Press")
    // Planned, and repeating: the prompt is answered.
    expect((await server.loadInbox(userId, at(MON))).items).toEqual([])

    // Saving the same week again keeps the sessions it still wants, exercises edited into them and all.
    await prisma.workoutSession.update({ where: { id: planned!.id }, data: { exercises: "[\"edited\"]" } })
    await server.saveWeekPlan(
      userId,
      { periodStart: MON, days: dates.map((date, i) => ({ date, slot: slots[i] })), repeat: { slots } },
      at(MON),
    )
    const kept = await prisma.workoutSession.findFirst({ where: { userId, name: "Push Day" } })
    expect(kept?.id).toBe(planned!.id)
    expect(kept?.exercises).toBe("[\"edited\"]")
    expect(await prisma.workoutSession.count({ where: { userId, status: "planned" } })).toBe(3)
    expect(await prisma.plannedCardio.count({ where: { userId } })).toBe(1)

    // Thursday: Monday's Upper, Wednesday's Push Day and its cardio didn't happen.
    inbox = await server.loadInbox(userId, at("2026-12-17"))
    const missedUpper = inbox.items.find((item) => item.kind === "missed-workout" && item.name === "Upper")
    const missedPush = inbox.items.find((item) => item.kind === "missed-workout" && item.name === "Push Day")
    const missedCardio = inbox.items.find((item) => item.kind === "missed-cardio")
    expect(missedUpper && missedPush && missedCardio).toBeTruthy()
    if (missedUpper?.kind !== "missed-workout" || missedPush?.kind !== "missed-workout") throw new Error("shape")
    expect(missedUpper.label).toBe("Mon")
    // Friday holds Lower already.
    expect(missedUpper.moveTo.map((day) => day.label)).toEqual(["Thu", "Sat", "Sun"])
    expect(missedUpper.swapWith.map((other) => other.name)).toEqual(["Lower"])

    // Move Upper to today.
    inbox = await server.resolveMissed(userId, { kind: "workout", id: missedUpper.id, action: "move", to: "2026-12-17" }, at("2026-12-17"))
    expect(inbox.items.some((item) => item.kind === "missed-workout" && item.name === "Upper")).toBe(false)
    // Swap Push Day with Friday's Lower: Push goes to Friday, Lower takes Wednesday and is the one missed now.
    inbox = await server.resolveMissed(userId, { kind: "workout", id: missedPush.id, action: "swap", withId: missedPush.swapWith[0]!.id }, at("2026-12-17"))
    const nowMissed = inbox.items.filter((item) => item.kind === "missed-workout")
    expect(nowMissed).toEqual([expect.objectContaining({ name: "Lower", label: "Wed" })])
    // Drop it, and the cardio.
    inbox = await server.resolveMissed(userId, { kind: "workout", id: (nowMissed[0] as { id: string }).id, action: "drop" }, at("2026-12-17"))
    inbox = await server.resolveMissed(userId, { kind: "cardio", id: missedCardio!.id, action: "drop" }, at("2026-12-17"))
    expect(inbox.items).toEqual([])
    const thisWeek = await server.loadWeekPlan(userId, "current", at("2026-12-17"))
    expect(thisWeek.days.map((day) => day.plan.workouts.map((w) => w.name))).toEqual([
      [], [], [], ["Upper"], ["Push Day"], [], [],
    ])

    // A move can't land on a planned day, nor in the past.
    await expect(
      server.resolveMissed(userId, { kind: "workout", id: thisWeek.days[3]!.plan.workouts[0]!.id, action: "move", to: "2026-12-18" }, at("2026-12-17")),
    ).rejects.toThrow(/open day/)

    // Thursday's Upper is done; Friday's Push Day isn't, and is never asked about once the week is over.
    await prisma.workoutSession.create({
      data: { userId, name: "Upper", date: new Date("2026-12-17T12:00:00Z"), status: "completed" },
    })

    // Next Monday: last week's leftover plans are gone and the repeating week filled this one in, once.
    inbox = await server.loadInbox(userId, at("2026-12-21"))
    expect(inbox.items).toEqual([])
    const old = await prisma.workoutSession.count({ where: { userId, status: "planned", date: { lt: new Date("2026-12-21T00:00:00Z") } } })
    expect(old).toBe(0)
    const next = await server.loadWeekPlan(userId, "current", at("2026-12-21"))
    expect(next.days.map((day) => day.plan.workouts.map((w) => w.name))).toEqual([
      ["Upper"], [], ["Push Day"], [], ["Lower"], [], [],
    ])
    expect(next.days[2]!.plan.cardio).toMatchObject({ minutes: 20, placement: "after" })
    // A plan deleted after the fill stays deleted.
    await prisma.workoutSession.deleteMany({ where: { userId, status: "planned", name: "Lower" } })
    await server.loadInbox(userId, at("2026-12-22"))
    expect(await prisma.workoutSession.count({ where: { userId, status: "planned" } })).toBe(2)

    // Next week planned by hand, without touching the repeating week: it won't fill that week in.
    await server.saveWeekPlan(
      userId,
      { periodStart: "2026-12-28", days: [{ date: "2026-12-29", slot: { workouts: [upper], cardio: null } }] },
      at("2026-12-22"),
    )
    await server.loadInbox(userId, at("2026-12-28"))
    const handPlanned = await server.loadWeekPlan(userId, "current", at("2026-12-28"))
    expect(handPlanned.days.map((day) => day.plan.workouts.map((w) => w.name))).toEqual([
      [], ["Upper"], [], [], [], [], [],
    ])

    // "This week" only: plans change, the repeating week doesn't.
    await server.saveWeekPlan(userId, { periodStart: "2026-12-21", days: [] }, at("2026-12-22"))
    const rest = { gte: new Date("2026-12-22T00:00:00Z"), lt: new Date("2026-12-28T00:00:00Z") }
    expect(await prisma.workoutSession.count({ where: { userId, status: "planned", date: rest } })).toBe(0)
    expect(await prisma.weekTemplate.count({ where: { userId } })).toBe(1)
    // Stopping it.
    await server.saveWeekPlan(userId, { periodStart: "2026-12-21", days: [], repeat: null }, at("2026-12-22"))
    expect(await prisma.weekTemplate.count({ where: { userId } })).toBe(0)

    // Only this week or the next.
    await expect(server.saveWeekPlan(userId, { periodStart: "2027-01-04", days: [] }, at("2026-12-22"))).rejects.toThrow(/this week or the next/)
    expect(await server.setPlanMode(userId, "self")).toBe("self")
    await expect(server.setPlanMode(userId, "boss")).rejects.toThrow()
  })

  it("never shows another member's past, undone plans to the crew", async () => {
    const { loadCommunityMonth } = await import("@/lib/community-month")
    const { stepsDayKey, addDaysToYmd } = await import("@/lib/steps-day")
    const viewer = await prisma.user.create({ data: { name: "Carlos", timeZone: TZ } })
    const today = stepsDayKey(new Date(), TZ)
    const yesterday = addDaysToYmd(today, -1)
    const noon = (day: string) => new Date(`${day}T12:00:00.000Z`)
    await prisma.workoutSession.createMany({
      data: [
        { userId, name: "Missed Legs", date: noon(yesterday), status: "planned" },
        { userId, name: "Today Legs", date: noon(today), status: "planned" },
      ],
    })
    await prisma.plannedCardio.create({ data: { userId, date: noon(yesterday), minutes: 25 } })
    const month = today.slice(0, 7)
    const memberIds = [userId, viewer.id]
    const names = (data: Awaited<ReturnType<typeof loadCommunityMonth>>, day: string) =>
      (data?.days[day]?.[userId]?.training ?? []).map((session) => session.name)

    const asCrew = await loadCommunityMonth(viewer.id, month, { memberIds })
    if (yesterday.startsWith(month)) {
      expect(names(asCrew, yesterday)).not.toContain("Missed Legs")
      expect(asCrew?.days[yesterday]?.[userId]?.plannedCardioMinutes).toBeUndefined()
    }
    expect(names(asCrew, today)).toContain("Today Legs")

    const asSelf = await loadCommunityMonth(userId, month, { memberIds })
    if (yesterday.startsWith(month)) expect(names(asSelf, yesterday)).toContain("Missed Legs")
  })

  it("plans one day from the hub's calendar, any day ahead, and repeats the week from it", { timeout: 30_000 }, async () => {
    const user = await prisma.user.create({
      data: { name: "Dani", timeZone: TZ, workoutGoalPerCycle: 3, trainingSplit: "upper_lower" },
    })
    const id = user.id
    const pull = await prisma.workoutTemplate.create({ data: { userId: id, name: "Pull Day", exercises: "[]" } })
    const far = "2027-02-10"

    let day = await server.loadDayPlan(id, far, at(MON))
    expect(day).toMatchObject({ date: far, editable: true, repeat: false, slot: { workouts: [], cardio: null } })
    expect(day.routines).toEqual([{ id: pull.id, name: "Pull Day" }])

    const pullDay = { name: "Pull Day", templateId: pull.id, focusId: null }
    day = await server.saveDayPlan(id, { date: far, slot: { workouts: [pullDay], cardio: { minutes: 30, placement: "before" } } }, at(MON))
    expect(day.slot.workouts.map((w) => w.name)).toEqual(["Pull Day"])
    expect(day.slot.workouts[0]?.templateId).toBe(pull.id)
    expect(day.slot.cardio).toEqual({ minutes: 30, placement: "before" })
    const session = await prisma.workoutSession.findFirst({ where: { userId: id, status: "planned" } })

    // Same lift, cardio off: the session stays as it is.
    day = await server.saveDayPlan(id, { date: far, slot: { workouts: [pullDay], cardio: null } }, at(MON))
    expect(day.slot.cardio).toBeNull()
    expect((await prisma.workoutSession.findFirst({ where: { userId: id, status: "planned" } }))?.id).toBe(session!.id)

    // A rest day.
    day = await server.saveDayPlan(id, { date: far, slot: { workouts: [], cardio: null } }, at(MON))
    expect(await prisma.workoutSession.count({ where: { userId: id, status: "planned" } })).toBe(0)

    // The past can't be planned.
    await expect(server.saveDayPlan(id, { date: "2026-12-13", slot: { workouts: [], cardio: null } }, at(MON))).rejects.toThrow(/today or a day ahead/)

    // This week: Tuesday planned, then "repeat": the repeating week is the week as planned.
    await server.saveDayPlan(id, { date: "2026-12-15", slot: { workouts: [pullDay], cardio: null } }, at(MON))
    day = await server.saveDayPlan(id, { date: "2026-12-15", repeat: true }, at(MON))
    expect(day.repeat).toBe(true)
    const template = await prisma.weekTemplate.findUnique({ where: { userId: id } })
    expect(JSON.parse(template!.slotsJson)[1].workouts[0].name).toBe("Pull Day")
    expect(template!.appliedThrough).toBe(MON)

    // Changing a day while it repeats changes that day of the repeating week too.
    const upper = { name: "Upper", templateId: null, focusId: "upper" }
    await server.saveDayPlan(id, { date: "2026-12-17", slot: { workouts: [upper], cardio: null } }, at(MON))
    const after = JSON.parse((await prisma.weekTemplate.findUnique({ where: { userId: id } }))!.slotsJson)
    expect(after[3].workouts[0].name).toBe("Upper")

    // Next week fills in from it.
    const next = await server.loadWeekPlan(id, "current", at("2026-12-21"))
    expect(next.days.map((d) => d.plan.workouts.map((w) => w.name))).toEqual([[], ["Pull Day"], [], ["Upper"], [], [], []])

    day = await server.saveDayPlan(id, { date: "2026-12-22", repeat: false }, at("2026-12-21"))
    expect(day.repeat).toBe(false)
    expect(await prisma.weekTemplate.count({ where: { userId: id } })).toBe(0)
  })
})
