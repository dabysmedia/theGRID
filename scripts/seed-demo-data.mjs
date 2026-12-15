#!/usr/bin/env node
/**
 * Fills prisma/demo.db with fake data for front-end work. Wipes the demo database's rows
 * first, and only ever opens demo.db, so real local data in dev.db is never touched.
 *
 * Dates are relative to "today", so re-run it (`npm run dev:demo -- --reset`) when the
 * data goes stale.
 */
import { randomBytes, scryptSync } from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"
import Database from "better-sqlite3"

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const DEMO_DB_PATH = path.join(REPO_ROOT, "prisma", "demo.db")

const DAYS = 150

/* ─── helpers ─── */

let seed = 42
function rand() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (min, max) => min + rand() * (max - min)
const int = (min, max) => Math.floor(between(min, max + 1))
const pick = (list) => list[int(0, list.length - 1)]
const chance = (p) => rand() < p
const round1 = (n) => Math.round(n * 10) / 10
const id = () => "demo" + randomBytes(10).toString("hex")

/** Prisma's SQLite adapter stores DateTime as ISO text with a +00:00 offset. */
const stamp = (date) => date.toISOString().replace("Z", "+00:00")

const now = new Date()
// Tracking days run 5am→5am local.
const todayLocal = new Date(now.getTime() - 5 * 3_600_000)
const dayParts = (ago) => {
  const d = new Date(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate() - ago)
  return [d.getFullYear(), d.getMonth(), d.getDate()]
}
/** A calendar day as the app stores it: UTC noon. */
const day = (ago) => new Date(Date.UTC(...dayParts(ago), 12))
const dayKey = (ago) => day(ago).toISOString().slice(0, 10)
/** A real instant at a local wall-clock time on that day. */
const at = (ago, hour, minute = 0) => new Date(...dayParts(ago), hour, minute)
/** Never in the future, so today's rows look logged "so far". */
const past = (date) => (date > now ? new Date(now.getTime() - int(1, 40) * 60_000) : date)
const hoursIntoToday = Math.max(1, (now - at(0, 5)) / 3_600_000)

let db
function insert(table, row) {
  const full = { ...row }
  const columns = Object.keys(full)
  const values = columns.map((key) => {
    const value = full[key]
    if (value instanceof Date) return stamp(value)
    if (typeof value === "boolean") return value ? 1 : 0
    if (value !== null && typeof value === "object") return JSON.stringify(value)
    return value
  })
  db.prepare(
    `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
  ).run(...values)
  return full
}
const add = (table, row) => insert(table, { id: id(), ...row })

function hashPin(pin) {
  const salt = randomBytes(16).toString("hex")
  return `scrypt$${salt}$${scryptSync(pin, salt, 32).toString("hex")}`
}

/* ─── catalogs ─── */

const MUSCLES = {
  chest: ["Chest", "#D62828"],
  shoulders: ["Shoulders", "#F77F00"],
  triceps: ["Triceps", "#2DC653"],
  biceps: ["Biceps", "#FFBE0B"],
  lats: ["Lats", "#2563EB"],
  back: ["Upper Back", "#1E40AF"],
  lowerback: ["Lower Back", "#312E81"],
  quads: ["Quadriceps", "#577590"],
  hamstrings: ["Hamstrings", "#90BE6D"],
  glutes: ["Glutes", "#6D597A"],
  calves: ["Calves", "#4CC9F0"],
  abs: ["Abdominals", "#E76F51"],
}
const muscle = (key) => ({
  name: MUSCLES[key][0],
  color: MUSCLES[key][1],
  code: MUSCLES[key][0].toUpperCase().replace(/ /g, "_"),
})

// name, category, primary, secondary, starting weight (lb), weekly gain
const EX = {
  bench: ["Barbell Bench Press - Medium Grip", "Free weight", "chest", ["shoulders", "triceps"], 155, 2],
  incline: ["Incline Dumbbell Press", "Free weight", "chest", ["shoulders", "triceps"], 55, 0.7],
  ohp: ["Dumbbell Shoulder Press", "Free weight", "shoulders", ["triceps"], 45, 0.6],
  lateral: ["Side Lateral Raise", "Free weight", "shoulders", [], 20, 0.25],
  pushdown: ["Triceps Pushdown", "Cable", "triceps", [], 50, 0.8],
  deadlift: ["Barbell Deadlift", "Free weight", "lowerback", ["hamstrings", "glutes", "back"], 255, 4],
  pulldown: ["Wide-Grip Lat Pulldown", "Cable", "lats", ["biceps", "back"], 120, 1.5],
  row: ["Bent Over Barbell Row", "Free weight", "back", ["biceps", "lats"], 135, 2],
  curl: ["Barbell Curl", "Free weight", "biceps", [], 65, 0.6],
  pullup: ["Pullups", "Body weight", "lats", ["biceps"], 0, 0],
  squat: ["Barbell Squat", "Free weight", "quads", ["glutes", "hamstrings"], 205, 3.5],
  rdl: ["Romanian Deadlift", "Free weight", "hamstrings", ["glutes", "lowerback"], 185, 2.5],
  legpress: ["Leg Press", "Machine", "quads", ["glutes"], 320, 6],
  legcurl: ["Lying Leg Curls", "Machine", "hamstrings", [], 90, 1],
  calf: ["Standing Calf Raises", "Machine", "calves", [], 140, 2],
  crunch: ["Cable Crunch", "Cable", "abs", [], 70, 1],
}

const ROUTINES = [
  { name: "Push Day", tags: ["Hypertrophy"], lifts: ["bench", "incline", "ohp", "lateral", "pushdown"] },
  { name: "Pull Day", tags: ["Strength"], lifts: ["deadlift", "pulldown", "row", "pullup", "curl"] },
  { name: "Leg Day", tags: ["Strength"], lifts: ["squat", "rdl", "legpress", "legcurl", "calf"] },
  { name: "Upper Pump + Abs", tags: ["Endurance"], lifts: ["incline", "row", "lateral", "curl", "crunch"] },
]

function exercise(key, { week, scale, completed }) {
  const [name, category, primary, secondary, base, gain] = EX[key]
  const weight = base ? Math.round(((base + gain * week) * scale) / 5) * 5 : 0
  const sets = [1, 2, 3].map((setNumber) => ({
    id: id().slice(0, 12),
    setNumber,
    weight,
    reps: completed ? Math.max(5, int(7, 11) - (setNumber - 1)) : 10,
    type: "working",
    completed,
    ...(completed ? { rir: int(0, 3), rirSkipped: false } : {}),
  }))
  return {
    id: id().slice(0, 12),
    name,
    notes: "",
    category,
    machineId: null,
    machineName: null,
    primaryMuscles: [muscle(primary)],
    secondaryMuscles: secondary.map(muscle),
    sets,
  }
}

const FOODS = {
  breakfast: [
    ["Greek yogurt with berries", 260, 24, 30, 5],
    ["Scrambled eggs & toast", 420, 26, 28, 22],
    ["Protein oatmeal", 380, 32, 48, 8],
    ["Built Bar Cookie Dough Chunk", 160, 15, 19, 4],
    ["Breakfast burrito", 540, 29, 51, 24],
  ],
  lunch: [
    ["Chicken burrito bowl", 680, 48, 70, 22],
    ["Turkey avocado sandwich", 520, 34, 46, 23],
    ["Salmon poke bowl", 610, 38, 68, 20],
    ["Chicken caesar wrap", 560, 40, 42, 26],
    ["Beef & rice meal prep", 640, 45, 62, 21],
  ],
  dinner: [
    ["Steak, potatoes & broccoli", 720, 52, 55, 30],
    ["Spaghetti with turkey meatballs", 690, 42, 78, 22],
    ["Grilled chicken tacos", 590, 44, 52, 22],
    ["Sushi platter", 650, 32, 96, 12],
    ["Margherita pizza, 3 slices", 780, 30, 90, 32],
  ],
  snack: [
    ["Whey protein shake", 160, 30, 6, 3],
    ["Apple & peanut butter", 270, 7, 32, 15],
    ["Beef jerky", 140, 22, 8, 3],
    ["Trail mix", 310, 9, 28, 20],
    ["Rice cakes", 110, 2, 24, 1],
  ],
}
const MEAL_SLOT = { breakfast: "morning", lunch: "afternoon", dinner: "evening", snack: "afternoon" }
const MEAL_HOUR = { breakfast: 8, lunch: 13, dinner: 19, snack: 16 }

/* ─── profiles ─── */

const MEMBERS = [
  { userId: "demo-carlos", name: "Carlos", color: "#22c55e", consistency: 0.92, weight: [216, 197], scale: 1, steps: 11000, full: true },
  { userId: "demo-maya", name: "Maya", color: "#a855f7", consistency: 0.95, weight: [142, 138], scale: 0.62, steps: 13500 },
  { userId: "demo-jordan", name: "Jordan", color: "#3b82f6", consistency: 0.75, weight: [178, 184], scale: 1.15, steps: 8000 },
  { userId: "demo-priya", name: "Priya", color: "#f97316", consistency: 0.82, weight: [156, 149], scale: 0.55, steps: 10500 },
  { userId: "demo-sam", name: "Alexandria Montgomery-Reyes", color: "#ef4444", consistency: 0.45, weight: [231, 226], scale: 0.9, steps: 6000, weightPrivate: true },
]

function seedMember(member) {
  const { userId, consistency, scale, full } = member

  insert("User", {
    id: userId,
    name: member.name,
    pinHash: hashPin("1234"),
    avatarColor: member.color,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    calorieGoalMode: member.weight[1] > member.weight[0] ? "bulk" : "cut",
    weightPrivate: Boolean(member.weightPrivate),
    protocolEnabled: Boolean(full),
    birthDate: "1999-08-16",
    workCycleEnabled: Boolean(full),
    workCycleAnchorDate: full ? dayKey(61) : null,
    workoutGoalPerCycle: 3,
    createdAt: day(DAYS),
    updatedAt: now,
  })

  /* goals */
  const goals = [
    ["calories", "daily", "down", member.weight[1] > member.weight[0] ? 3000 : 2300, "cal"],
    ["steps", "daily", "up", 10000, "steps"],
    ["sleep", "daily", "up", 8, "hrs"],
    ["water", "daily", "up", 96, "oz"],
    ["cardio", "daily", "up", 30, "min"],
    ["workouts", "weekly", "up", 4, "sessions"],
    ["running", "per_session", "up", 3, "mi"],
    ["alcohol", "weekly", "down", 7, "units"],
    ["recovery", "daily", "up", 7, "score"],
    ["bowel", "daily", "up", 1, "logs"],
  ]
  for (const [category, goalType, direction, target, unit] of goals) {
    add("Goal", { category, goalType, direction, target, unit, userId, createdAt: day(DAYS) })
  }

  /* bodyweight */
  const [from, to] = member.weight
  const weighIns = []
  for (let ago = DAYS; ago >= 0; ago--) {
    if (ago > 0 && !chance(consistency * 0.75)) continue
    const progress = 1 - ago / DAYS
    weighIns.push({ ago, value: round1(from + (to - from) * progress + between(-1.2, 1.2)) })
  }
  const low = weighIns.reduce((a, b) => (b.value < a.value ? b : a))
  const longGoal = add("LongGoal", {
    name: "Bodyweight",
    category: "bodyweight",
    target: to > from ? to + 6 : to - 7,
    unit: "lbs",
    direction: to > from ? "up" : "down",
    startValue: from,
    recordLow: low.value,
    recordLowDate: day(low.ago),
    userId,
    createdAt: day(DAYS),
  })
  for (const w of weighIns) {
    add("LongGoalEntry", { goalId: longGoal.id, date: day(w.ago), value: w.value, createdAt: past(at(w.ago, 7)) })
  }

  /* saved meals + templates */
  for (const [mealType, foods] of Object.entries(FOODS)) {
    for (const [name, calories, protein, carbs, fat] of foods.slice(0, 3)) {
      add("SavedMeal", {
        name,
        mealType,
        foodCategory: mealType === "snack" ? "snack" : "meal",
        calories,
        protein,
        carbs,
        fat,
        useCount: int(1, 30),
        userId,
        createdAt: day(int(20, DAYS)),
      })
    }
  }
  ROUTINES.forEach((routine, sortOrder) => {
    add("WorkoutTemplate", {
      name: routine.name,
      tags: routine.tags,
      sortOrder,
      userId,
      createdAt: day(DAYS),
      exercises: routine.lifts.map((key) => {
        const ex = exercise(key, { week: 0, scale, completed: false })
        const { sets, ...rest } = ex
        return { ...rest, setRows: sets.map((s) => ({ id: s.id, weight: "", reps: "10" })) }
      }),
    })
  })

  /* daily rows */
  let rotation = 0
  let lastSession = null
  for (let ago = DAYS; ago >= 0; ago--) {
    const date = day(ago)
    const today = ago === 0
    const week = Math.floor((DAYS - ago) / 7)
    const weekend = [0, 6].includes(date.getUTCDay())

    // food
    if (today || chance(consistency)) {
      const meals = ["breakfast", "lunch", "dinner", "snack"].filter((meal) =>
        today ? at(0, MEAL_HOUR[meal]) <= now || meal === "breakfast" : meal !== "snack" || chance(0.7),
      )
      for (const mealType of meals) {
        const [description, calories, protein, carbs, fat] = pick(FOODS[mealType])
        add("CalorieEntry", {
          date,
          mealType,
          mealSlot: MEAL_SLOT[mealType],
          description,
          calories,
          protein,
          carbs,
          fat,
          portionAmount: 1,
          portionUnit: "serving",
          userId,
          createdAt: past(at(ago, MEAL_HOUR[mealType], int(0, 45))),
        })
      }
      for (let i = 0, n = today ? Math.min(3, Math.ceil(hoursIntoToday / 4)) : int(2, 6); i < n; i++) {
        add("WaterEntry", { date, amountOz: pick([12, 16, 24]), userId, createdAt: past(at(ago, 9 + i * 2)) })
      }
    }

    // steps, with hourly buckets starting at 05:00
    const dayShare = today ? Math.min(1, hoursIntoToday / 17) : 1
    const total = Math.round(member.steps * between(0.55, 1.45) * dayShare)
    const weights = Array.from({ length: 24 }, (_, i) => {
      const awake = i >= 2 && i <= 17 && (!today || i <= hoursIntoToday)
      return awake ? between(0.2, [3, 7, 13].includes(i) ? 3 : 1) : 0
    })
    if (today && !weights.some(Boolean)) weights[0] = 1
    const sum = weights.reduce((a, b) => a + b, 0)
    const hourly = weights.map((w) => Math.round((total * w) / sum))
    add("StepEntry", {
      date,
      count: hourly.reduce((a, b) => a + b, 0),
      hourlyJson: hourly,
      userId,
      createdAt: past(at(ago, 21)),
    })

    // sleep (night ending on this day)
    if (today || chance(consistency)) {
      const asleep = int(weekend ? 400 : 330, weekend ? 540 : 500)
      const awake = int(18, 55)
      const inBed = asleep + awake
      const wake = past(at(ago, weekend ? 8 : 6, int(0, 55)))
      const bed = new Date(wake.getTime() - inBed * 60_000)
      const deep = Math.round(asleep * between(0.13, 0.23))
      const rem = Math.round(asleep * between(0.18, 0.26))
      const light = asleep - deep - rem
      const stages = []
      let cursor = bed.getTime()
      for (let cycle = 0; cycle < 4; cycle++) {
        for (const [type, minutes] of [["AWAKE", awake], ["LIGHT", light], ["DEEP", deep], ["REM", rem]]) {
          const end = cursor + (minutes / 4) * 60_000
          stages.push({ type, startTime: new Date(cursor).toISOString(), endTime: new Date(end).toISOString() })
          cursor = end
        }
      }
      const score = Math.max(35, Math.min(97, Math.round((asleep / 480) * 85 + between(-6, 10))))
      add("SleepEntry", {
        date,
        bedtime: bed,
        wakeTime: wake,
        quality: Math.max(1, Math.min(5, Math.round(score / 20))),
        score,
        remMinutes: rem,
        lightMinutes: light,
        deepMinutes: deep,
        awakeMinutes: awake,
        minutesAsleep: asleep,
        minutesInSleepPeriod: inBed,
        minutesToFallAsleep: int(4, 22),
        minutesAfterWakeUp: int(0, 12),
        restlessMinutes: int(5, 30),
        interruptionCount: int(0, 5),
        efficiency: round1((asleep / inBed) * 100),
        stagesJson: stages,
        userId,
        createdAt: past(wake),
      })
    }

    // strength: ~4 days a week
    if (ago > 0 && [1, 2, 4, 6].includes(date.getUTCDay()) && chance(consistency)) {
      const routine = ROUTINES[rotation++ % ROUTINES.length]
      const duration = int(42, 82)
      const startedAt = at(ago, 17, int(0, 50))
      const finishedAt = new Date(startedAt.getTime() + duration * 60_000)
      const session = add("WorkoutSession", {
        name: routine.name,
        date,
        startedAt,
        finishedAt,
        duration,
        status: "completed",
        exercises: routine.lifts.map((key) => exercise(key, { week, scale, completed: true })),
        bodyWeightLb: round1(to),
        userId,
        createdAt: startedAt,
      })
      lastSession = { session, routine, ago }
    }

    // cardio and runs
    if (!today && chance(0.28 * consistency)) {
      const activityType = pick(["cycling", "stair_stepper", "elliptical", "rowing", "swimming"])
      const minutes = int(20, 55)
      const startTime = at(ago, 12, int(0, 50))
      add("CardioEntry", {
        date,
        startTime,
        endTime: new Date(startTime.getTime() + minutes * 60_000),
        activityType,
        minutes,
        calories: minutes * int(7, 11),
        distanceMeters: activityType === "cycling" ? minutes * int(300, 450) : null,
        avgHeartRate: int(118, 156),
        activeZoneMinutes: Math.round(minutes * between(0.4, 0.9)),
        userId,
        createdAt: startTime,
        updatedAt: startTime,
      })
    }
    if ((today && full) || chance(0.2 * consistency)) {
      const km = round1(between(2.5, 9))
      add("RunEntry", {
        date,
        distance: km,
        duration: Math.round(km * between(5.4, 7)),
        environment: chance(0.7) ? "outdoor" : "treadmill",
        userId,
        createdAt: past(at(ago, 7)),
      })
    }

    // alcohol, bowel
    if (chance(weekend ? 0.45 : 0.08)) {
      const drinkType = pick(["beer", "wine", "spirits", "cocktail"])
      const quantity = int(1, 3)
      add("AlcoholEntry", { date, drinkType, quantity, units: round1(quantity * between(1, 2)), userId, createdAt: past(at(ago, 21)) })
    }
    if (chance(0.8)) {
      add("BowelEntry", { date, time: past(at(ago, 7, int(0, 59))), bristolScale: pick([3, 4, 4, 4, 5, 2]), userId, createdAt: past(at(ago, 8)) })
    }

    // recovery + vitals
    if (today || chance(consistency * 0.8)) {
      add("RecoveryDailyEntry", {
        date,
        pain: int(1, 4),
        energy: int(5, 9),
        mood: int(5, 9),
        soreness: int(2, 7),
        stress: int(2, 6),
        mobility: int(5, 9),
        sleepFeel: int(4, 9),
        domsJson: chance(0.6) ? [{ key: "front:ankles:left", score: int(2, 6) }] : [],
        userId,
        createdAt: past(at(ago, 9)),
        updatedAt: past(at(ago, 9)),
      })
    }
    const rhr = int(51, 62)
    add("VitalDailyEntry", {
      date,
      restingHeartRate: rhr,
      hrvMs: round1(between(48, 86)),
      hrAvg: rhr + int(14, 24),
      hrMin: rhr - int(3, 7),
      hrMax: int(138, 182),
      zonesJson: [1, 2, 3, 4, 5].map((n) => ({ zone: `ZONE_${n}`, minutes: int(2, Math.max(4, 70 - n * 12)) })),
      thresholdsJson: [
        ["REST", 40, 113], ["ZONE_1", 113, 140], ["ZONE_2", 140, 153],
        ["ZONE_3", 153, 166], ["ZONE_4", 166, 180], ["ZONE_5", 180, 205],
      ].map(([zone, minBpm, maxBpm]) => ({ zone, minBpm, maxBpm })),
      userId,
      createdAt: past(at(ago, 22)),
      updatedAt: past(at(ago, 22)),
    })

    // all-day heart rate for the last two weeks of the main profile
    if (full && ago < 14) {
      for (let slot = 0; slot < 288; slot += 1) {
        const time = new Date(at(ago, 5).getTime() + slot * 5 * 60_000)
        if (time > now) break
        const hour = time.getHours()
        const asleep = hour >= 23 || hour < 6
        const training = hour === 17
        const bpm = Math.round((asleep ? rhr : training ? 138 : 74) + between(-5, training ? 28 : 12))
        add("HeartRateSample", { date, time, bpm, userId, createdAt: time })
      }
    }
  }

  /* progression hero for the most recent session */
  if (lastSession) {
    const { session, routine, ago } = lastSession
    const movements = routine.lifts.map((key, i) => ({
      exerciseName: EX[key][0],
      outcome: i < 3 ? "progressed" : "held",
      completedSets: 3,
      totalReps: int(22, 31),
      bestSetText: `${EX[key][4]} lb × ${int(7, 10)}`,
      comparisonText: null,
      newBestText: null,
      nextRecText: `Keep ${EX[key][4]} lb and add reps toward 10 at 1 RIR`,
      confidence: "medium",
      lowConfidenceSource: null,
      flagged: false,
    }))
    add("WorkoutProgressionSummary", {
      sessionId: session.id,
      userId,
      createdAt: session.finishedAt,
      updatedAt: session.finishedAt,
      summaryJson: {
        sessionId: session.id,
        sessionName: routine.name,
        dateKey: dayKey(ago),
        finishedAt: session.finishedAt.toISOString(),
        exercisesProgressed: 3,
        exercisesHeld: movements.length - 3,
        exercisesAdjusted: 0,
        repPrs: 2,
        loadPrs: 1,
        totalRepDelta: 6,
        headline: "Strong session",
        message: `3 of ${movements.length} movements progressed`,
        nextPriority: `${movements[0].exerciseName}: ${movements[0].nextRecText}`,
        movements,
      },
    })
  }

  /* today's plan */
  add("WorkoutSession", {
    name: ROUTINES[rotation % ROUTINES.length].name,
    date: day(0),
    startedAt: now,
    status: "planned",
    exercises: ROUTINES[rotation % ROUTINES.length].lifts.map((key) => exercise(key, { week: 20, scale, completed: false })),
    userId,
    createdAt: now,
  })

  if (full) seedExtras(userId)
}

/** Habits, journal, injuries, peptides, fasting and coach — main profile only. */
function seedExtras(userId) {
  const habits = [
    ["Read 20 pages", "book", "#3b82f6", 0.8],
    ["Creatine", "check", "#22c55e", 0.95],
    ["Stretch 10 min", "flame", "#f97316", 0.55],
    ["No phone after 11", "moon", "#a855f7", 0.4],
    ["Meditate", "heart", "#ef4444", 0.65],
  ]
  habits.forEach(([name, icon, color, rate], sortOrder) => {
    const habit = add("Habit", { name, icon, color, sortOrder, userId, createdAt: day(DAYS) })
    for (let ago = 90; ago >= 0; ago--) {
      if (ago === 0 && sortOrder > 1) continue
      if (chance(rate)) add("HabitCompletion", { habitId: habit.id, date: day(ago), createdAt: past(at(ago, 20)) })
    }
  })

  const notes = [
    "Great session today. Bench finally moved after two weeks stuck.",
    "Slept badly and it showed. Kept the weights light and called it a win.",
    "Long walk after dinner. Hunger has been much easier to manage this week.",
    "Hit a new low on the scale this morning. The weekly average is finally trending the way I want, even with the weekend out.\n\nNext up: stop skipping mobility.",
    "Work was a lot. Still got the steps in.",
    "Legs are wrecked. Worth it.",
  ]
  for (let ago = 1; ago <= 60; ago += int(2, 5)) {
    add("JournalEntry", {
      date: day(ago),
      content: pick(notes),
      mood: int(2, 5),
      attachedStats: chance(0.6)
        ? { steps: { count: int(6000, 15000) }, calories: { total: int(1800, 2600), protein: int(120, 190) } }
        : {},
      userId,
      createdAt: past(at(ago, 22)),
      updatedAt: past(at(ago, 22)),
    })
  }

  const injuries = [
    { conditionKey: "ankle_sprain", bodyRegion: "leftLeg", segments: ["front:ankles:left"], onset: 12, status: "improving", severity: "moderate" },
    { conditionKey: "common_cold", bodyRegion: null, segments: [], onset: 55, status: "recovered", severity: "mild", resolved: 48, kind: "illness" },
  ]
  for (const injury of injuries) {
    const record = add("InjuryRecord", {
      conditionKey: injury.conditionKey,
      kind: injury.kind ?? "injury",
      bodyRegion: injury.bodyRegion,
      bodySegmentKeysJson: injury.segments,
      onsetDate: day(injury.onset),
      resolvedAt: injury.resolved ? day(injury.resolved) : null,
      severity: injury.severity,
      status: injury.status,
      userId,
      createdAt: day(injury.onset),
      updatedAt: now,
    })
    ;["rest", "ice", "hydration"].forEach((treatmentKey, i) => {
      add("TreatmentLog", {
        injuryId: record.id,
        date: day(injury.onset - i),
        treatmentKey,
        completed: i < 2,
        userId,
        createdAt: day(injury.onset - i),
      })
    })
  }

  const sites = ["abdomen_upper_left", "abdomen_upper_right", "abdomen_lower_left", "abdomen_lower_right"]
  for (let week = 11; week >= 0; week--) {
    const ago = week * 7 + 2
    add("PeptideEntry", {
      date: day(ago),
      injectedAt: at(ago, 20),
      compound: "retatrutide",
      doseMg: week > 7 ? 2 : week > 3 ? 4 : 6,
      injectionSite: sites[week % 4],
      userId,
      createdAt: at(ago, 20),
    })
  }
  for (let ago = 30; ago >= 0; ago--) {
    add("PeptideDailyEntry", { date: day(ago), hungerLevel: int(2, 7), userId, createdAt: past(at(ago, 18)), updatedAt: past(at(ago, 18)) })
  }

  add("FastingProfile", { userId, mode: "clock", updatedAt: now })

  // The hub's fasting tracker: 16:8, two weeks of fasts (a few short, a few kept going), the latest under way.
  seedFasts(userId)

  const conversation = add("CoachConversation", { title: "Breaking a bench plateau", userId, createdAt: day(3), updatedAt: day(3) })
  const messages = [
    ["user", "My bench has been stuck for two weeks. What should I change?"],
    ["assistant", "Your last six push days show reps holding steady at the same load.\n\n**Try this for the next three weeks:**\n\n1. Add one back-off set at 90% for 8 reps\n2. Keep 1–2 reps in reserve on the first two sets\n3. Aim for 8 hours of sleep — you averaged under 7 this week"],
    ["user", "And protein?"],
    ["assistant", "You're averaging about 150 g. For your weight, 170–190 g is a reasonable target."],
  ]
  messages.forEach(([role, content], i) => {
    add("CoachMessage", { conversationId: conversation.id, role, content, userId, createdAt: new Date(at(3, 12).getTime() + i * 60_000) })
  })
}

/** Two weeks of a 16:8 schedule, as the hub's Fasting area keeps it; the last fast began last night. */
export function seedFasts(userId, database) {
  if (database) db = database
  add("FastingPlan", { userId, fastHours: 16, running: true, updatedAt: now })
  for (let ago = 14; ago >= 1; ago--) {
    const start = at(ago, 20, int(0, 50))
    if (ago === 1) {
      add("FastEntry", { userId, startedAt: past(start), endedAt: null, goalHours: 16, extended: false, createdAt: start })
      continue
    }
    if (chance(0.12)) continue
    const hours = chance(0.2) ? between(12.5, 15.2) : between(16, 18.2)
    add("FastEntry", {
      userId,
      startedAt: start,
      endedAt: new Date(start.getTime() + hours * 3_600_000),
      goalHours: 16,
      extended: hours > 16.5 && chance(0.5),
      createdAt: start,
    })
  }
}

export function seedDemoData() {
  db = new Database(DEMO_DB_PATH)
  try {
    db.pragma("foreign_keys = OFF")
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
    db.transaction(() => {
      for (const { name } of tables) db.prepare(`DELETE FROM "${name}"`).run()
      for (const member of MEMBERS) seedMember(member)
      // A brand-new profile, for checking empty states.
      insert("User", {
        id: "demo-empty",
        name: "Newbie",
        pinHash: hashPin("1234"),
        avatarColor: "#14b8a6",
        createdAt: now,
        updatedAt: now,
      })
    })()
    const broken = db.pragma("foreign_key_check")
    if (broken.length) throw new Error(`Seed left ${broken.length} broken references`)
    const counts = tables
      .map(({ name }) => [name, db.prepare(`SELECT COUNT(*) AS c FROM "${name}"`).get().c])
      .filter(([, c]) => c > 0)
    console.log("[demo-seed] Rows:", counts.map(([n, c]) => `${n} ${c}`).join(", "))
    console.log("[demo-seed] Every profile's PIN is 1234")
  } finally {
    db.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seedDemoData()
}
