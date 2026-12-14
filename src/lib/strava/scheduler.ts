import "server-only"

import { isStravaConfigured } from "@/lib/strava/config"
import { syncStravaForAllUsers } from "@/lib/strava/sync"

const INTERVAL_MS = 15 * 60 * 1000
const INITIAL_DELAY_MS = 60_000

const state = globalThis as typeof globalThis & {
  __thegridStravaScheduler?: { timer: ReturnType<typeof setInterval>; running: boolean }
}

async function tick() {
  const s = state.__thegridStravaScheduler
  if (!s || s.running || !isStravaConfigured()) return
  s.running = true
  try {
    const result = await syncStravaForAllUsers({ days: 3 })
    if (result.users > 0) {
      console.log(`[strava scheduler] synced users=${result.users} ok=${result.ok} failed=${result.failed} skipped=${result.skipped}`)
    }
  } catch (e) {
    console.error("[strava scheduler]", e)
  } finally {
    s.running = false
  }
}

/**
 * In-process 15-minute Strava pull, started from instrumentation in production
 * only (same as Google Health). Disable with STRAVA_SCHEDULER=0.
 */
export function startStravaScheduler() {
  if (process.env.STRAVA_SCHEDULER === "0") return
  if (state.__thegridStravaScheduler) return
  const timer = setInterval(() => void tick(), INTERVAL_MS)
  timer.unref?.()
  state.__thegridStravaScheduler = { timer, running: false }
  setTimeout(() => void tick(), INITIAL_DELAY_MS).unref?.()
}
