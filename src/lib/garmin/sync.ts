import "server-only"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"
import { accessToken, decryptKey, garminGet, GarminError } from "./client"
import { garminSyncWindow } from "./window"
import { parseYyyyMmDdToStoredDate } from "@/lib/dateStorage"
import { isPlainWalkingActivity } from "@/lib/cardio"
import { isPlausibleWeighIn } from "@/lib/entry-limits"
import { syncGuardKey, tryBeginSync, wearableSyncGuard } from "@/lib/wearables/sync-guard"

type Row = Record<string, unknown>
function obj(v: unknown): Row {
  return v && typeof v === "object" ? (v as Row) : {}
}
function rows(v: unknown): Row[] {
  if (!Array.isArray(v)) throw new GarminError("Garmin returned an unexpected data format.")
  return v.map(obj)
}
function num(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}
function instant(v: unknown) {
  if (typeof v !== "number" && typeof v !== "string") return null
  const date = new Date(
    typeof v === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v)
      ? v.replace(" ", "T") + "Z"
      : v,
  )
  return Number.isFinite(+date) ? date : null
}
function minutes(v: unknown) {
  const n = num(v)
  return n == null ? null : Math.round(n / 60)
}

export async function syncGarmin(userId: string) {
  const link = await prisma.garminConnection.findUniqueOrThrow({
    where: { userId },
    include: { user: { select: { timeZone: true } } },
  })
  const guard = { userId, encryptedKey: link.encryptedKey }
  async function fail(message: string): Promise<never> {
    await prisma.garminConnection.updateMany({ where: guard, data: { lastError: message } })
    throw new GarminError(message)
  }
  let apiKey: string
  try {
    apiKey = await decryptKey(link.encryptedKey, userId)
  } catch (err) {
    // The stored key no longer opens: the server's key file changed, or the row is damaged.
    console.error(`[garmin sync] user=${userId} stored key could not be decrypted:`, err)
    return fail("Garmin key could not be read. Reconnect Garmin in Settings.")
  }
  const errors: string[] = []
  let succeeded = 0
  try {
    const token = await accessToken(apiKey)
    const { start, end } = garminSyncWindow(new Date(), link.user.timeZone)
    const query = "?startDate=" + start + "&endDate=" + end
    const range = "/" + start + "/" + end
    async function importRows(
      label: string,
      get: () => Promise<Row[]>,
      save: (tx: Prisma.TransactionClient, r: Row, date: Date, key: string) => Promise<void>,
    ) {
      try {
        const data = await get()
        await prisma.$transaction(
          async (tx) => {
            if (!(await tx.garminConnection.findFirst({ where: guard, select: { userId: true } })))
              throw new Error("Disconnected")
            for (const r of data) {
              const key = String(r.calendarDate ?? r.startTimeLocal ?? "").slice(0, 10)
              if (key < start || key > end || !/^\d{4}-\d{2}-\d{2}$/.test(key)) continue
              await save(tx, r, parseYyyyMmDdToStoredDate(key), key)
            }
          },
          { timeout: 30000 },
        )
        succeeded++
      } catch (err) {
        // The cause stays in the server log; the member is told which data types failed.
        console.error(`[garmin sync] user=${userId} ${label} failed:`, err)
        errors.push(label)
      }
    }
    const source = "garmin"
    const unique = (externalId: string) => ({ userId_externalId: { userId, externalId } })
    await importRows(
      "daily stats",
      async () =>
        rows(obj(await garminGet("/usersummary-service/v2/dailysummaries" + query, token)).data),
      async (tx, r, date, key) => {
        const count = num(obj(obj(r.movement).steps).value)
        if (
          count != null &&
          count >= 0 &&
          !(await tx.stepEntry.findFirst({
            where: { userId, date, source: "google-health" },
            select: { id: true },
          }))
        ) {
          const externalId = "garmin:steps:" + key
          await tx.stepEntry.upsert({
            where: unique(externalId),
            create: { userId, date, source, externalId, count },
            update: { count },
          })
        }
        const hr = obj(r.heartRate)
        const values = {
          restingHeartRate: num(hr.restingValue),
          hrMin: num(hr.minValue),
          hrMax: num(hr.maxValue),
        }
        if (Object.values(values).some((v) => v != null)) {
          const externalId = "garmin:vitals:" + key
          await tx.vitalDailyEntry.upsert({
            where: unique(externalId),
            create: { userId, date, source, externalId, ...values },
            update: values,
          })
        }
      },
    )
    await importRows(
      "HRV",
      async () => rows(obj(await garminGet("/hrv-service/hrv/daily" + range, token)).hrvSummaries),
      async (tx, r, date, key) => {
        const hrvMs = num(r.lastNightAvg)
        if (hrvMs == null) return
        const externalId = "garmin:vitals:" + key
        await tx.vitalDailyEntry.upsert({
          where: unique(externalId),
          create: { userId, date, source, externalId, hrvMs },
          update: { hrvMs },
        })
      },
    )
    await importRows(
      "sleep",
      async () =>
        rows(await garminGet("/sleep-service/sleep/dailySleepSummariesByDate" + query, token)),
      async (tx, r, date, key) => {
        const bedtime = instant(r.sleepStartTimestampGMT),
          wakeTime = instant(r.sleepEndTimestampGMT)
        if (!bedtime || !wakeTime || wakeTime <= bedtime) return
        const externalId = "garmin:sleep:" + String(r.id ?? key)
        const values = {
          bedtime,
          wakeTime,
          minutesAsleep: minutes(r.sleepTimeSeconds),
          lightMinutes: minutes(r.lightSleepSeconds),
          deepMinutes: minutes(r.deepSleepSeconds),
          remMinutes: minutes(r.remSleepSeconds),
          awakeMinutes: minutes(r.awakeSleepSeconds),
          score: num(obj(obj(r.sleepScores).overall).value),
        }
        await tx.sleepEntry.upsert({
          where: unique(externalId),
          create: { userId, date, source, externalId, ...values },
          update: { date, ...values },
        })
      },
    )
    await importRows(
      "weigh-ins",
      async () => rows(await garminGet("/weight-service/weight/all" + range, token)),
      async (tx, r, date, key) => {
        const kg = num(r.weight)
        if (kg == null || kg <= 0) return
        const goal =
          (await tx.longGoal.findFirst({ where: { userId, category: "bodyweight" } })) ??
          (await tx.longGoal.create({
            data: {
              userId,
              category: "bodyweight",
              name: "Bodyweight",
              direction: "down",
              target: 0,
              unit: "lbs",
            },
          }))
        const externalId = "garmin:weight:" + String(r.timestampGMT ?? r.date ?? key)
        const value =
          Math.round((goal.unit.toLowerCase().startsWith("kg") ? kg : kg * 2.20462262) * 10) / 10
        // A corrupt reading never lands as a weigh-in.
        if (!isPlausibleWeighIn(value, goal.unit)) return
        await tx.longGoalEntry.upsert({
          where: { goalId_externalId: { goalId: goal.id, externalId } },
          create: { goalId: goal.id, date, source, externalId, value },
          update: { date, value },
        })
      },
    )
    await importRows(
      "activities",
      async () => {
        const all: Row[] = []
        const seen = new Set<unknown>()
        for (let offset = 0; ; ) {
          const batch = rows(
            await garminGet(
              "/activitylist-service/activities/search/activities" +
                query +
                "&excludeChildren=true&limit=100&start=" +
                offset,
              token,
            ),
          )
          if (batch.length && seen.has(batch[0].activityId))
            throw new GarminError("Repeated Garmin activity page.")
          if (batch.length) seen.add(batch[0].activityId)
          all.push(...batch)
          if (batch.length < 100) return all
          offset += batch.length
        }
      },
      async (tx, r, date) => {
        const startTime = instant(r.startTimeGMT),
          seconds = num(r.duration)
        if (!startTime || seconds == null || seconds <= 0 || r.activityId == null) return
        const externalId = "garmin:activity:" + r.activityId
        const type = String(obj(r.activityType).typeKey ?? "activity")
        // Plain walks (walking, casual_walking, speed_walking, …) are already in steps:
        // never cardio, and never a workout (that would floor the day at B). Clear any
        // copy an earlier sync filed as a workout.
        if (isPlainWalkingActivity(type)) {
          await tx.workoutEntry.deleteMany({ where: { userId, source, externalId } })
          return
        }
        const name = String(r.activityName || type.replaceAll("_", " "))
        const cardio = /running|cycling|swimming|rowing|elliptical|hiit|cardio|stair/.exec(
          type,
        )?.[0]
        if (cardio) {
          const values = {
            date,
            startTime,
            endTime: new Date(+startTime + seconds * 1000),
            activityType: cardio === "stair" ? "stair_stepper" : cardio,
            displayName: name,
            minutes: seconds / 60,
            distanceMeters: num(r.distance),
            calories: num(r.calories),
            avgHeartRate: num(r.averageHR) == null ? null : Math.round(Number(r.averageHR)),
          }
          await tx.cardioEntry.upsert({
            where: unique(externalId),
            create: { userId, source, externalId, ...values },
            update: values,
          })
        } else {
          const values = { date, type, name, duration: Math.round(seconds / 60) }
          await tx.workoutEntry.upsert({
            where: unique(externalId),
            create: { userId, source, externalId, ...values },
            update: values,
          })
        }
      },
    )
  } catch (err) {
    if (!(err instanceof GarminError))
      console.error(`[garmin sync] user=${userId} could not reach Garmin:`, err)
    return fail(err instanceof GarminError ? err.message : "Could not reach Garmin. Try again later.")
  }
  // Some types synced and some didn't: the sync still counts (lastSyncAt moves on), and
  // lastError names what failed, so the hub flags it and Settings says what.
  const lastError = !errors.length
    ? null
    : succeeded
      ? "Some Garmin data did not sync: " + errors.join(", ") + ". Try again later."
      : "Could not sync Garmin " + errors.join(", ") + ". Try again later."
  await prisma.garminConnection.updateMany({
    where: guard,
    data: { lastError, ...(succeeded ? { lastSyncAt: new Date() } : {}) },
  })
  if (lastError) throw new GarminError(lastError)
}

/**
 * Background sync for every connected profile (the in-process scheduler and
 * /api/garmin/cron). A profile whose Garmin sync is already running (a manual
 * sync, or the other trigger) is skipped. Logs each failure with its cause.
 */
export async function syncGarminForAllUsers() {
  const connections = await prisma.garminConnection.findMany({ select: { userId: true } })
  const guard = wearableSyncGuard()
  let ok = 0
  let failed = 0
  let skipped = 0
  for (const { userId } of connections) {
    const release = tryBeginSync(guard, syncGuardKey("garmin", userId))
    if (!release) {
      skipped++
      continue
    }
    try {
      await syncGarmin(userId)
      ok++
    } catch (err) {
      failed++
      // GarminError text is already the cause (the unexpected ones were logged in full above).
      console.error(
        `[garmin sync] user=${userId} failed:`,
        err instanceof GarminError ? err.message : err,
      )
    } finally {
      release()
    }
  }
  return { users: connections.length, ok, failed, skipped }
}
