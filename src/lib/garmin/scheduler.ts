import "server-only"
import { syncGarminForAllUsers } from "./sync"

const state = globalThis as typeof globalThis & { garminTimer?: ReturnType<typeof setInterval> }
export function startGarminScheduler() {
  if (state.garminTimer) return
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      // Each failing profile is logged with its cause inside; the member sees it in Settings.
      const result = await syncGarminForAllUsers()
      console.log(
        `[garmin scheduler] synced users=${result.users} ok=${result.ok} failed=${result.failed} skipped=${result.skipped}`,
      )
    } catch (err) {
      console.error("[garmin scheduler] Could not run the scheduled sync:", err)
    } finally {
      running = false
    }
  }
  const startup = setTimeout(() => void tick(), 45_000)
  startup.unref()
  state.garminTimer = setInterval(() => void tick(), 15 * 60 * 1000)
  state.garminTimer.unref()
}
