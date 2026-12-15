import "server-only"

import { isFatSecretRefreshEnabled } from "@/lib/fatsecret/config"
import { countOverdueFatSecretRows, refreshFatSecretRows } from "@/lib/fatsecret/refresh"

/**
 * Hourly in-process refresh of FatSecret-linked rows (production only, from
 * instrumentation.ts). Rows go stale at 20 hours, so an hourly run keeps every
 * row under FatSecret's 24-hour limit with a few misses to spare.
 */
const INTERVAL_MS = 60 * 60 * 1000
const INITIAL_DELAY_MS = 90_000

const globalForScheduler = globalThis as unknown as {
  __thegridFatSecretScheduler?: { started: boolean; running: boolean; timer?: ReturnType<typeof setInterval> }
}

function state() {
  globalForScheduler.__thegridFatSecretScheduler ??= { started: false, running: false }
  return globalForScheduler.__thegridFatSecretScheduler
}

async function tick() {
  const s = state()
  if (s.running || !isFatSecretRefreshEnabled()) return
  s.running = true
  try {
    const result = await refreshFatSecretRows()
    const overdue = await countOverdueFatSecretRows()
    if (result.foods > 0 || result.failedFoods > 0 || overdue > 0) {
      console.log(
        `[fatsecret refresh] foods=${result.foods} rows=${result.rows} unlinked=${result.unlinked} failedFoods=${result.failedFoods} overdue24h=${overdue}`,
      )
    }
  } catch (e) {
    console.error("[fatsecret refresh]", e)
  } finally {
    s.running = false
  }
}

export function startFatSecretScheduler() {
  const s = state()
  if (s.started) return
  s.started = true
  if (!isFatSecretRefreshEnabled()) {
    console.log("[fatsecret refresh] off (no credentials, FATSECRET_SEARCH=0 or FATSECRET_REFRESH=0)")
  }
  setTimeout(() => void tick(), INITIAL_DELAY_MS)
  s.timer = setInterval(() => void tick(), INTERVAL_MS)
  if (typeof s.timer.unref === "function") s.timer.unref()
}
