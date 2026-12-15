/**
 * Trophies: collectibles a profile wins from what it logs. The catalog and its rules live here
 * (pure, shared by the server and the app); the server stores only when each was first won
 * (`TrophyAward`), so a trophy once won stays won. A member pins up to three to the front of the
 * trophy case on their profile.
 *
 * Each trophy belongs to a series (its colours), a tier (its metal) and a form (what it is: a race
 * medal on a ribbon, a cup on a plinth, a challenge coin, a crest, a rosette, a plaque, a star, a
 * crystal, a kettlebell, a chainring, an enamel pin). Its rule is one number read from
 * `TrophyFacts` against a target, so locked trophies can show how close they are.
 */

export type TrophyTier = "bronze" | "silver" | "gold" | "platinum"

export type TrophySeries =
  | "run"
  | "ride"
  | "lift"
  | "steps"
  | "streak"
  | "grade"
  | "log"
  | "sleep"
  | "level"
  | "crew"

/** What the trophy is, as an object: the app draws each form its own way. */
export type TrophyForm =
  | "medal"
  | "cup"
  | "coin"
  | "crest"
  | "rosette"
  | "plaque"
  | "star"
  | "crystal"
  | "kettlebell"
  | "chainring"
  | "pin"

/** The icon struck on it, when it has no lettering (`glyph`). The app maps these to its icons. */
export type TrophyIcon =
  | "sparkles"
  | "flame"
  | "target"
  | "star"
  | "grid"
  | "radio"
  | "footprints"
  | "dumbbell"
  | "moon"
  | "crown"
  | "trophy"
  | "medal"
  | "shield"
  | "bike"
  | "book"
  | "scale"
  | "utensils"
  | "check"
  | "droplet"
  | "zap"

/** Everything the rules read, worked out on the server from the profile's logs (see trophies-server). */
export type TrophyFacts = {
  /** Days checked in (any track logged) since the grid started. */
  checkIns: number
  /** Longest check-in streak. */
  bestStreak: number
  /** Longest run of days with the daily goals met. */
  bestGoalStreak: number
  /** Days graded A with 95+ performance points. */
  perfectDays: number
  /** Days graded S. */
  sDays: number
  /** Longest run of days graded A or S. */
  bestARun: number
  /** Days with five or more tracks logged. */
  fullLogDays: number
  /** Toward "80% of the last 30 days", 0–80 (held back until a week has passed). */
  consistencyScore: number
  level: number
  /** Runs logged. */
  runs: number
  /** The longest single run, in km. */
  longestRunKm: number
  runMiles: number
  /** Rides logged (cycling cardio, indoor or out). */
  rides: number
  /** The longest single ride, in km (rides with a distance). */
  longestRideKm: number
  rideKm: number
  rideMinutes: number
  /** The most steps in one tracking day. */
  bestStepsDay: number
  /** Longest run of days with 10,000 steps or more. */
  bestStepStreak: number
  totalSteps: number
  workouts: number
  /** The most workouts in one Monday-to-Sunday week. */
  bestLiftWeek: number
  /** Nights with sleep tracked. */
  nights: number
  /** Days with food logged. */
  foodDays: number
  journal: number
  weighIns: number
  habits: number
  /** Finished days ranked first in a community of two or more. */
  dayWins: number
  /** Finished weeks ranked first in a community of two or more. */
  weekWins: number
  /** Finished weeks in the top three of a community of three or more. */
  podiumWeeks: number
}

export type TrophyDefinition = {
  id: string
  name: string
  /** What earns it, as the member reads it. */
  description: string
  series: TrophySeries
  tier: TrophyTier
  form: TrophyForm
  /** Lettering struck on it ("5K", "S"); otherwise the icon. */
  glyph?: string
  icon: TrophyIcon
  fact: keyof TrophyFacts
  target: number
  /** How progress reads: "3 of 7 days". */
  unit: string
  /** Decimal places for progress (km run). */
  digits?: number
}

export const SHOWCASE_SIZE = 3

export const TIER_ORDER: Record<TrophyTier, number> = { bronze: 1, silver: 2, gold: 3, platinum: 4 }

export const TIER_LABEL: Record<TrophyTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
}

export const FORM_LABEL: Record<TrophyForm, string> = {
  medal: "Race medal",
  cup: "Cup",
  coin: "Challenge coin",
  crest: "Crest",
  rosette: "Rosette",
  plaque: "Plaque",
  star: "Star",
  crystal: "Crystal",
  kettlebell: "Kettlebell",
  chainring: "Chainring",
  pin: "Enamel pin",
}

/**
 * Each series' colours: a ribbon (stripes, outside in) and an enamel. They echo the hub's areas:
 * the lift yellow, the cardio cyan, the 10k-steps green.
 */
export const SERIES_META: Record<TrophySeries, { label: string; ribbon: [string, string, string]; enamel: string }> = {
  run: { label: "Race day", ribbon: ["#0a6fd6", "#38d8ff", "#ffffff"], enamel: "#1aa7f0" },
  ride: { label: "Cycling", ribbon: ["#86198f", "#f472d0", "#fdf4ff"], enamel: "#d946ef" },
  lift: { label: "Lifting", ribbon: ["#151515", "#ffd21f", "#151515"], enamel: "#f2b705" },
  steps: { label: "Steps", ribbon: ["#118a46", "#4cf58a", "#eafff1"], enamel: "#22c063" },
  streak: { label: "Streaks", ribbon: ["#ff5a1f", "#ffb020", "#fff1c2"], enamel: "#ff6a1f" },
  grade: { label: "Grades", ribbon: ["#9aa000", "#e3ed19", "#101400"], enamel: "#c9d40f" },
  log: { label: "Logging", ribbon: ["#9f1239", "#fb7185", "#fff1f2"], enamel: "#f43f5e" },
  sleep: { label: "Sleep", ribbon: ["#2e2a7a", "#818cf8", "#e0e4ff"], enamel: "#6366f1" },
  level: { label: "Levels", ribbon: ["#0f1d4a", "#e2e8f0", "#facc15"], enamel: "#1e3a8a" },
  crew: { label: "Community", ribbon: ["#0f766e", "#5eead4", "#fde68a"], enamel: "#14b8a6" },
}

export const SERIES_ORDER: TrophySeries[] = ["run", "ride", "lift", "steps", "streak", "grade", "log", "sleep", "level", "crew"]

export const TROPHIES: readonly TrophyDefinition[] = [
  // Race day: race medals for one run as far as a race, a cup for the miles.
  { id: "run_first", name: "First Stride", description: "Log your first run", series: "run", tier: "bronze", form: "coin", icon: "footprints", fact: "runs", target: 1, unit: "run" },
  { id: "run_5k", name: "5K Finisher", description: "Run 5 km in one go", series: "run", tier: "bronze", form: "medal", glyph: "5K", icon: "footprints", fact: "longestRunKm", target: 5, unit: "km", digits: 1 },
  { id: "run_10k", name: "10K Finisher", description: "Run 10 km in one go", series: "run", tier: "silver", form: "medal", glyph: "10K", icon: "footprints", fact: "longestRunKm", target: 10, unit: "km", digits: 1 },
  { id: "run_half", name: "Half Marathon", description: "Run a half marathon, 21.1 km, in one go", series: "run", tier: "gold", form: "medal", glyph: "13.1", icon: "footprints", fact: "longestRunKm", target: 21.0975, unit: "km", digits: 1 },
  { id: "run_100mi", name: "Hundred Miler", description: "Run 100 miles in total", series: "run", tier: "gold", form: "cup", glyph: "100", icon: "footprints", fact: "runMiles", target: 100, unit: "mi", digits: 1 },
  { id: "run_full", name: "Marathon", description: "Run a full marathon, 42.2 km, in one go", series: "run", tier: "platinum", form: "medal", glyph: "26.2", icon: "footprints", fact: "longestRunKm", target: 42.195, unit: "km", digits: 1 },

  // Cycling: chainrings for one ride, the rest for time and distance in the saddle.
  { id: "ride_first", name: "Clipped In", description: "Log your first ride", series: "ride", tier: "bronze", form: "chainring", icon: "bike", fact: "rides", target: 1, unit: "ride" },
  { id: "ride_25k", name: "Quarter Century", description: "Ride 25 km in one go", series: "ride", tier: "silver", form: "chainring", glyph: "25K", icon: "bike", fact: "longestRideKm", target: 25, unit: "km", digits: 1 },
  { id: "ride_hours", name: "Saddle Time", description: "Spend 20 hours riding", series: "ride", tier: "silver", form: "pin", glyph: "20h", icon: "bike", fact: "rideMinutes", target: 1200, unit: "minutes" },
  { id: "ride_100k", name: "Metric Century", description: "Ride 100 km in one go", series: "ride", tier: "gold", form: "chainring", glyph: "100K", icon: "bike", fact: "longestRideKm", target: 100, unit: "km", digits: 1 },
  { id: "ride_500", name: "Road Warrior", description: "Ride 500 km in total", series: "ride", tier: "gold", form: "plaque", glyph: "500", icon: "bike", fact: "rideKm", target: 500, unit: "km" },
  { id: "ride_2000", name: "Grand Tour", description: "Ride 2,000 km in total", series: "ride", tier: "platinum", form: "cup", glyph: "2K", icon: "bike", fact: "rideKm", target: 2000, unit: "km" },

  // Lifting: kettlebells for the count, a crest for a big week.
  { id: "lift_first", name: "First Rep", description: "Log your first workout", series: "lift", tier: "bronze", form: "kettlebell", icon: "dumbbell", fact: "workouts", target: 1, unit: "workout" },
  { id: "lift_10", name: "Ten Down", description: "Log 10 workouts", series: "lift", tier: "bronze", form: "coin", glyph: "10", icon: "dumbbell", fact: "workouts", target: 10, unit: "workouts" },
  { id: "lift_week", name: "Heavy Week", description: "Train 5 times in one week", series: "lift", tier: "silver", form: "crest", glyph: "5×", icon: "dumbbell", fact: "bestLiftWeek", target: 5, unit: "workouts" },
  { id: "lift_50", name: "Iron Fifty", description: "Log 50 workouts", series: "lift", tier: "silver", form: "kettlebell", glyph: "50", icon: "dumbbell", fact: "workouts", target: 50, unit: "workouts" },
  { id: "lift_100", name: "Century Club", description: "Log 100 workouts", series: "lift", tier: "gold", form: "plaque", glyph: "100", icon: "dumbbell", fact: "workouts", target: 100, unit: "workouts" },
  { id: "lift_250", name: "Ironclad", description: "Log 250 workouts", series: "lift", tier: "platinum", form: "kettlebell", glyph: "250", icon: "dumbbell", fact: "workouts", target: 250, unit: "workouts" },

  // Steps
  { id: "steps_10k", name: "Ten Thousand", description: "Walk 10,000 steps in one day", series: "steps", tier: "bronze", form: "coin", glyph: "10K", icon: "footprints", fact: "bestStepsDay", target: 10000, unit: "steps" },
  { id: "steps_streak", name: "Step Streak", description: "Walk 10,000 steps 7 days in a row", series: "steps", tier: "silver", form: "rosette", glyph: "7", icon: "footprints", fact: "bestStepStreak", target: 7, unit: "days" },
  { id: "steps_20k", name: "Twenty Thousand", description: "Walk 20,000 steps in one day", series: "steps", tier: "silver", form: "star", glyph: "20K", icon: "footprints", fact: "bestStepsDay", target: 20000, unit: "steps" },
  { id: "steps_30k", name: "Long Haul", description: "Walk 30,000 steps in one day", series: "steps", tier: "gold", form: "star", glyph: "30K", icon: "footprints", fact: "bestStepsDay", target: 30000, unit: "steps" },
  { id: "steps_million", name: "Millionaire", description: "Walk a million steps in total", series: "steps", tier: "gold", form: "plaque", glyph: "1M", icon: "footprints", fact: "totalSteps", target: 1_000_000, unit: "steps" },
  { id: "steps_5m", name: "Globetrotter", description: "Walk five million steps in total", series: "steps", tier: "platinum", form: "crystal", glyph: "5M", icon: "footprints", fact: "totalSteps", target: 5_000_000, unit: "steps" },

  // Streaks: challenge coins, carried in a pocket every day.
  { id: "first_spark", name: "First Spark", description: "Check in for the first time", series: "streak", tier: "bronze", form: "coin", icon: "sparkles", fact: "checkIns", target: 1, unit: "check-in" },
  { id: "streak_7", name: "Week Warrior", description: "Check in 7 days in a row", series: "streak", tier: "bronze", form: "coin", glyph: "7", icon: "flame", fact: "bestStreak", target: 7, unit: "days" },
  { id: "streak_30", name: "Month of Fire", description: "Check in 30 days in a row", series: "streak", tier: "silver", form: "coin", glyph: "30", icon: "flame", fact: "bestStreak", target: 30, unit: "days" },
  { id: "locked_in", name: "Locked In", description: "Meet your daily goals 7 days in a row", series: "streak", tier: "silver", form: "crest", icon: "target", fact: "bestGoalStreak", target: 7, unit: "days" },
  { id: "streak_100", name: "Centurion", description: "Check in 100 days in a row", series: "streak", tier: "gold", form: "cup", glyph: "100", icon: "flame", fact: "bestStreak", target: 100, unit: "days" },
  { id: "streak_365", name: "Full Orbit", description: "Check in 365 days in a row", series: "streak", tier: "platinum", form: "crystal", glyph: "365", icon: "flame", fact: "bestStreak", target: 365, unit: "days" },

  // Grades
  { id: "full_grid", name: "Full Grid", description: "Log five tracks in one day", series: "grade", tier: "bronze", form: "pin", icon: "grid", fact: "fullLogDays", target: 1, unit: "day" },
  { id: "perfect_day", name: "Perfect Day", description: "Earn an A with 95 or more performance points", series: "grade", tier: "silver", form: "star", icon: "star", fact: "perfectDays", target: 1, unit: "day" },
  { id: "signal_lock", name: "Signal Lock", description: "Check in on 80% of the last 30 days", series: "grade", tier: "silver", form: "rosette", icon: "radio", fact: "consistencyScore", target: 80, unit: "%" },
  { id: "straight_as", name: "Straight A's", description: "Earn an A or better 7 days in a row", series: "grade", tier: "gold", form: "crest", glyph: "A", icon: "star", fact: "bestARun", target: 7, unit: "days" },
  { id: "s_rank", name: "S-Rank", description: "Earn an S: the whole day, done right", series: "grade", tier: "platinum", form: "crystal", glyph: "S", icon: "star", fact: "sDays", target: 1, unit: "day" },

  // Logging: the everyday habit of writing it down.
  { id: "log_food_7", name: "Food Diary", description: "Log food on 7 days", series: "log", tier: "bronze", form: "rosette", icon: "utensils", fact: "foodDays", target: 7, unit: "days" },
  { id: "log_journal_10", name: "Dear Diary", description: "Write 10 journal entries", series: "log", tier: "bronze", form: "pin", icon: "book", fact: "journal", target: 10, unit: "entries" },
  { id: "log_weigh_30", name: "On the Scale", description: "Weigh in 30 times", series: "log", tier: "silver", form: "coin", glyph: "30", icon: "scale", fact: "weighIns", target: 30, unit: "weigh-ins" },
  { id: "log_habits_100", name: "Creature of Habit", description: "Complete habits 100 times", series: "log", tier: "silver", form: "crest", glyph: "100", icon: "check", fact: "habits", target: 100, unit: "habits" },
  { id: "log_food_100", name: "Clean Ledger", description: "Log food on 100 days", series: "log", tier: "gold", form: "plaque", glyph: "100", icon: "utensils", fact: "foodDays", target: 100, unit: "days" },
  { id: "log_days_365", name: "Logbook", description: "Check in on 365 days", series: "log", tier: "platinum", form: "cup", glyph: "365", icon: "book", fact: "checkIns", target: 365, unit: "days" },

  // Sleep
  { id: "sleep_7", name: "Lights Out", description: "Track 7 nights of sleep", series: "sleep", tier: "bronze", form: "coin", icon: "moon", fact: "nights", target: 7, unit: "nights" },
  { id: "sleep_30", name: "Night Watch", description: "Track 30 nights of sleep", series: "sleep", tier: "silver", form: "rosette", glyph: "30", icon: "moon", fact: "nights", target: 30, unit: "nights" },
  { id: "sleep_100", name: "Dreamer", description: "Track 100 nights of sleep", series: "sleep", tier: "gold", form: "star", glyph: "100", icon: "moon", fact: "nights", target: 100, unit: "nights" },

  // Levels: crests of rank.
  { id: "level_3", name: "Rookie", description: "Reach level 3", series: "level", tier: "bronze", form: "crest", glyph: "3", icon: "shield", fact: "level", target: 3, unit: "level" },
  { id: "level_5", name: "Vanguard", description: "Reach level 5", series: "level", tier: "silver", form: "crest", glyph: "5", icon: "shield", fact: "level", target: 5, unit: "level" },
  { id: "level_10", name: "Prime", description: "Reach level 10", series: "level", tier: "gold", form: "crest", glyph: "10", icon: "shield", fact: "level", target: 10, unit: "level" },
  { id: "level_20", name: "Legend", description: "Reach level 20", series: "level", tier: "platinum", form: "crest", glyph: "20", icon: "crown", fact: "level", target: 20, unit: "level" },

  // Community: the prizes you take from the crew.
  { id: "crew_day", name: "Day One", description: "Finish a day first in your community", series: "crew", tier: "bronze", form: "rosette", glyph: "1st", icon: "crown", fact: "dayWins", target: 1, unit: "day" },
  { id: "crew_podium", name: "Podium", description: "Finish a week in the top three of a community of three or more", series: "crew", tier: "silver", form: "star", icon: "medal", fact: "podiumWeeks", target: 1, unit: "week" },
  { id: "crew_week", name: "Week Champion", description: "Finish a week first in your community", series: "crew", tier: "gold", form: "cup", icon: "trophy", fact: "weekWins", target: 1, unit: "week" },
  { id: "crew_dynasty", name: "Dynasty", description: "Finish 4 weeks first in your community", series: "crew", tier: "platinum", form: "cup", glyph: "4", icon: "crown", fact: "weekWins", target: 4, unit: "weeks" },
]

const BY_ID = new Map(TROPHIES.map((trophy) => [trophy.id, trophy]))

export function trophyById(id: string): TrophyDefinition | undefined {
  return BY_ID.get(id)
}

/** One trophy as the profile shows it. */
export type TrophyState = {
  id: string
  earned: boolean
  /** ISO time it was first earned; null while locked. */
  earnedAt: string | null
  /** Earned but not opened yet: it shows as new. */
  isNew: boolean
  /** Toward the target, capped at it once earned. */
  current: number
  target: number
}

/** What `GET /api/trophies` answers. */
export type TrophyCase = {
  trophies: TrophyState[]
  /** Up to SHOWCASE_SIZE earned trophy ids pinned to the front of the case, in order. */
  showcase: string[]
  /** False when the member hasn't pinned any: the showcase is then their best, picked for them. */
  showcasePinned: boolean
}

/** Every trophy's progress from the facts: earned when the fact reaches the target. */
export function evaluateTrophies(facts: TrophyFacts): { id: string; reached: boolean; current: number; target: number }[] {
  return TROPHIES.map((trophy) => {
    const value = Number.isFinite(facts[trophy.fact]) ? Math.max(0, facts[trophy.fact]) : 0
    // A hair under a race distance still counts (GPS and rounding: a "5.00 km" run stored as 4.996).
    const slack = trophy.fact === "longestRunKm" || trophy.fact === "longestRideKm" ? 0.01 : 0
    const reached = value >= trophy.target - slack
    return { id: trophy.id, reached, current: reached ? trophy.target : value, target: trophy.target }
  })
}

/** The rarer first, then the newer: how earned trophies rank for the showcase picked for a member. */
export function compareTrophyPrestige(
  a: { id: string; earnedAt: string | null },
  b: { id: string; earnedAt: string | null },
): number {
  const tierA = TIER_ORDER[trophyById(a.id)?.tier ?? "bronze"]
  const tierB = TIER_ORDER[trophyById(b.id)?.tier ?? "bronze"]
  if (tierA !== tierB) return tierB - tierA
  return (b.earnedAt ?? "").localeCompare(a.earnedAt ?? "")
}

/**
 * The showcase: the pinned trophies by slot, or, when none are pinned, the best SHOWCASE_SIZE
 * earned. Ids that are unknown or not earned are dropped.
 */
export function resolveShowcase(
  awards: { trophyId: string; earnedAt: string; showcaseSlot: number | null }[],
): { ids: string[]; pinned: boolean } {
  const known = awards.filter((award) => BY_ID.has(award.trophyId))
  const pinned = known
    .filter((award) => award.showcaseSlot != null)
    .sort((a, b) => (a.showcaseSlot ?? 0) - (b.showcaseSlot ?? 0))
    .slice(0, SHOWCASE_SIZE)
  if (pinned.length > 0) return { ids: pinned.map((award) => award.trophyId), pinned: true }
  const best = known
    .map((award) => ({ id: award.trophyId, earnedAt: award.earnedAt }))
    .sort(compareTrophyPrestige)
    .slice(0, SHOWCASE_SIZE)
  return { ids: best.map((award) => award.id), pinned: false }
}

/**
 * A requested showcase, cleaned: known, earned, no repeats, at most SHOWCASE_SIZE. Null when the
 * request isn't a list of strings.
 */
export function sanitizeShowcase(requested: unknown, earned: ReadonlySet<string>): string[] | null {
  if (!Array.isArray(requested) || requested.some((id) => typeof id !== "string")) return null
  const out: string[] = []
  for (const id of requested as string[]) {
    if (!earned.has(id) || out.includes(id) || !BY_ID.has(id)) continue
    out.push(id)
    if (out.length === SHOWCASE_SIZE) break
  }
  return out
}

/** "3.2 of 5 km", "12 of 30 days", "Level 3 of 5". */
export function formatTrophyProgress(trophy: TrophyDefinition, current: number): string {
  const fmt = (value: number) =>
    value.toLocaleString("en-US", { maximumFractionDigits: trophy.digits ?? 0 })
  if (trophy.unit === "level") return `Level ${fmt(Math.floor(current))} of ${fmt(trophy.target)}`
  if (trophy.unit === "%") return `${fmt(Math.floor(current))}% of ${fmt(trophy.target)}%`
  const shown = trophy.digits ? Math.floor(current * 10 ** trophy.digits) / 10 ** trophy.digits : Math.floor(current)
  return `${fmt(shown)} of ${fmt(trophy.target)} ${trophy.unit}`
}

/** The catalog in the order the case shows it: by series, then by tier. */
export function trophiesInCaseOrder(): TrophyDefinition[] {
  return [...TROPHIES].sort(
    (a, b) =>
      SERIES_ORDER.indexOf(a.series) - SERIES_ORDER.indexOf(b.series) ||
      TIER_ORDER[a.tier] - TIER_ORDER[b.tier] ||
      a.target - b.target,
  )
}

/**
 * Records read off a profile's days (yyyy-MM-dd → values): the most steps in a day, the longest
 * run of 10,000-step days, and the most workouts in one Monday-to-Sunday week.
 */
export function dailyRecords(days: ReadonlyMap<string, { steps: number; workouts: number }>) {
  let bestStepsDay = 0
  let bestStepStreak = 0
  let run = 0
  let previous: number | null = null
  const weeks = new Map<number, number>()
  for (const day of [...days.keys()].sort()) {
    const values = days.get(day)!
    const n = dayNumber(day)
    if (n == null) continue
    bestStepsDay = Math.max(bestStepsDay, values.steps)
    if (values.steps >= 10_000) {
      run = previous != null && n === previous + 1 ? run + 1 : 1
      previous = n
      bestStepStreak = Math.max(bestStepStreak, run)
    } else {
      run = 0
      previous = null
    }
    if (values.workouts > 0) {
      // Day 0 (1970-01-01) was a Thursday: Monday-based weeks start 3 days earlier.
      const week = Math.floor((n + 3) / 7)
      weeks.set(week, (weeks.get(week) ?? 0) + values.workouts)
    }
  }
  return { bestStepsDay, bestStepStreak, bestLiftWeek: Math.max(0, ...weeks.values()) }
}

/** Days since 1970-01-01 for a yyyy-MM-dd key; null when it isn't one. */
function dayNumber(day: string): number | null {
  const ms = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) : null
}
