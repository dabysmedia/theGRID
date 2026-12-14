import "server-only"

import { isWhoopConfigured } from "@/lib/whoop/config"
import { syncWhoopForAllUsers } from "@/lib/whoop/sync"

const INTERVAL_MS = 15 * 60 * 1000
const INITIAL_DELAY_MS = 75_000

const state = globalThis as typeof globalThis & {
  __thegridWhoopScheduler?: { timer: ReturnType<typeof setInterval>; running: boolean }
}

async function tick() {
  const s = state.__thegridWhoopScheduler
  if (!s || s.running || !isWhoopConfigured()) return
  s.running = true
  try {
    const result = await syncWhoopForAllUsers({ days: 3 })
    if (result.users > 0) {
      console.log(`[whoop scheduler] synced users=${result.users} ok=${result.ok} failed=${result.failed} skipped=${result.skipped}`)
    }
  } catch (e) {
    console.error("[whoop scheduler]", e)
  } finally {
    s.running = false
  }
}

/**
 * In-process 15-minute Whoop pull, started from instrumentation in production
 * only (same as Google Health and Strava). Disable with WHOOP_SCHEDULER=0.
 */
export function startWhoopScheduler() {
  if (process.env.WHOOP_SCHEDULER === "0") return
  if (state.__thegridWhoopScheduler) return
  const timer = setInterval(() => void tick(), INTERVAL_MS)
  timer.unref?.()
  state.__thegridWhoopScheduler = { timer, running: false }
  setTimeout(() => void tick(), INITIAL_DELAY_MS).unref?.()
}
