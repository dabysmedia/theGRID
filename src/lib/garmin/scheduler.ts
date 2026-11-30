import "server-only"
import { prisma } from "@/lib/prisma"
import { syncGarmin } from "./sync"

const state = globalThis as typeof globalThis & { garminTimer?: ReturnType<typeof setInterval> }
export function startGarminScheduler() {
  if (state.garminTimer) return
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      const profiles = await prisma.garminConnection.findMany({ select: { userId: true } })
      for (const { userId } of profiles) {
        try {
          await syncGarmin(userId)
        } catch {
          /* Per-profile errors are shown in Settings. */
        }
      }
    } catch {
      console.error("[Garmin] Could not load connections for scheduled sync.")
    } finally {
      running = false
    }
  }
  const startup = setTimeout(() => void tick(), 45_000)
  startup.unref()
  state.garminTimer = setInterval(() => void tick(), 15 * 60 * 1000)
  state.garminTimer.unref()
}
