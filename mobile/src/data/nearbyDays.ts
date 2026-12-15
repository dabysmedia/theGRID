import { useQueryClient } from "@tanstack/react-query"
import { addDays } from "date-fns"
import { useEffect } from "react"

import { apiJson } from "~/api/client"
import { useUser } from "~/session/SessionContext"
import { dayKeyOf, parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { whenIdle } from "~/ui/idle"

const DAY_KEY = /\d{4}-\d{2}-\d{2}/g
/** How long after the hub settles on a day the days beside it are fetched (at the first idle moment after that). */
const NEARBY_AFTER_MS = 800
/** A day fetched ahead this recently is not fetched again. */
const FRESH_MS = 60_000

/**
 * The day before the one shown, and the day after (up to today), fetched
 * ahead while the app is idle: every request on screen that is for the shown
 * day alone is asked for those days too. Stepping to one of them then builds
 * it once, with its own numbers, instead of building it with the last day's
 * and again as each of its own comes in.
 */
export function useNearbyDays() {
  const client = useQueryClient()
  const userId = useUser().id
  const { activeDate, today } = useActiveDate()
  useEffect(() => {
    const days = [-1, 1].map((n) => dayKeyOf(addDays(parseDayKey(activeDate), n))).filter((day) => day <= today)
    return whenIdle(() => {
      for (const query of client.getQueryCache().findAll({ queryKey: ["api", userId], type: "active" })) {
        const path = query.queryKey[2]
        if (typeof path !== "string") continue
        // Only a request for this one day (a range, or a request for some other day, is left alone).
        const dates = path.match(DAY_KEY)
        if (!dates || dates.some((date) => date !== activeDate)) continue
        for (const day of days) {
          const next = path.split(activeDate).join(day)
          void client.prefetchQuery({ queryKey: ["api", userId, next], queryFn: () => apiJson(next), staleTime: FRESH_MS })
        }
      }
    }, NEARBY_AFTER_MS)
  }, [client, userId, activeDate, today])
}
