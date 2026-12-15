import "server-only"

import { UserError } from "@/lib/current-user"
import { isOnVacation, normalizeDayKey } from "@/lib/vacation-mode"
import { loadUserVacations } from "@/lib/vacation-server"

/** Calorie and weight logging stay paused on vacation days (and only on those). */
export async function assertNotVacationBlocked(userId: string, dateInput: string | undefined | null) {
  const dayKey = normalizeDayKey(dateInput ?? undefined)
  if (!dayKey) return
  if (isOnVacation(await loadUserVacations(userId), dayKey)) {
    throw new UserError(
      "Vacation mode is on. Calorie and weight logging resume on your return date.",
      403
    )
  }
}
