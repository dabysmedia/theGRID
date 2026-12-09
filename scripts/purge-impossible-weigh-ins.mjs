#!/usr/bin/env node
/**
 * One-off retcon: deletes bodyweight weigh-ins outside the physically possible range
 * (50–1000 lb, or the kg equivalent for kg goals) across every user, from any source
 * (manual, Garmin, Whoop, Google Health). Also clears a goal's stored all-time low when
 * that low is itself impossible, so the app rebuilds it from the remaining entries.
 *
 *   node scripts/purge-impossible-weigh-ins.mjs --dry-run   # counts only, no writes
 *   node scripts/purge-impossible-weigh-ins.mjs             # delete
 *
 * Uses the same DB path resolution as the app (DATABASE_PATH / DATA_DIR, else
 * prisma/dev.db). On Railway: `railway run node scripts/purge-impossible-weigh-ins.mjs`
 * won't see the volume — run it inside the service (railway ssh) instead.
 *
 * The range mirrors WEIGH_IN_MIN_LB / WEIGH_IN_MAX_LB in src/lib/entry-limits.ts
 * (duplicated because plain Node scripts can't import the app's TypeScript).
 */
import Database from "better-sqlite3"
import fs from "node:fs"
import { resolveSqliteFilePath } from "./resolve-db-path.mjs"

const WEIGH_IN_MIN_LB = 50
const WEIGH_IN_MAX_LB = 1000
const LB_PER_KG = 2.2046226218

const dryRun = process.argv.includes("--dry-run")

function isPlausible(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) return false
  const lb = typeof unit === "string" && /^kgs?$/i.test(unit.trim()) ? value * LB_PER_KG : value
  return lb >= WEIGH_IN_MIN_LB && lb <= WEIGH_IN_MAX_LB
}

const dbPath = resolveSqliteFilePath()
if (!fs.existsSync(dbPath)) {
  console.error(`[purge-impossible-weigh-ins] Database file not found: ${dbPath}`)
  process.exit(1)
}

const db = new Database(dbPath)
console.log(`[purge-impossible-weigh-ins] ${dryRun ? "DRY RUN — " : ""}database: ${dbPath}`)

const rows = db
  .prepare(
    `SELECT e."id" AS id, e."value" AS value, e."date" AS date, e."source" AS source,
            g."id" AS goalId, g."unit" AS unit, g."userId" AS userId, u."name" AS userName
       FROM "LongGoalEntry" e
       JOIN "LongGoal" g ON g."id" = e."goalId"
       LEFT JOIN "User" u ON u."id" = g."userId"
      WHERE g."category" = 'bodyweight'`,
  )
  .all()

const bad = rows.filter((row) => !isPlausible(row.value, row.unit))

const goals = db
  .prepare(
    `SELECT g."id" AS goalId, g."unit" AS unit, g."recordLow" AS recordLow,
            g."userId" AS userId, u."name" AS userName
       FROM "LongGoal" g
       LEFT JOIN "User" u ON u."id" = g."userId"
      WHERE g."category" = 'bodyweight' AND g."recordLow" IS NOT NULL`,
  )
  .all()
const badLows = goals.filter((goal) => !isPlausible(goal.recordLow, goal.unit))

const byUser = new Map()
for (const row of bad) {
  const key = row.userId ?? "(no user)"
  const entry = byUser.get(key) ?? { name: row.userName ?? "(unknown)", rows: [] }
  entry.rows.push(row)
  byUser.set(key, entry)
}

console.log(`Scanned ${rows.length} weigh-in rows; ${bad.length} out of range across ${byUser.size} user(s).`)
for (const [userId, { name, rows: userRows }] of byUser) {
  console.log(`  ${name} (${userId}): ${userRows.length}`)
  if (!dryRun) {
    for (const row of userRows) {
      const date = typeof row.date === "number" ? new Date(row.date).toISOString() : row.date
      console.log(`    - ${row.id}  ${date}  ${row.value} ${row.unit}  source=${row.source ?? "manual"}`)
    }
  }
}
console.log(`Stored all-time lows out of range: ${badLows.length}`)

if (dryRun) {
  console.log("Dry run: nothing deleted.")
  db.close()
  process.exit(0)
}

const deleteEntry = db.prepare(`DELETE FROM "LongGoalEntry" WHERE "id" = ?`)
const clearLow = db.prepare(
  `UPDATE "LongGoal" SET "recordLow" = NULL, "recordLowDate" = NULL WHERE "id" = ?`,
)
const result = db.transaction(() => {
  let deleted = 0
  for (const row of bad) deleted += deleteEntry.run(row.id).changes
  let cleared = 0
  for (const goal of badLows) cleared += clearLow.run(goal.goalId).changes
  return { deleted, cleared }
})()

console.log(`Deleted ${result.deleted} weigh-in row(s); cleared ${result.cleared} stored all-time low(s).`)
db.close()
