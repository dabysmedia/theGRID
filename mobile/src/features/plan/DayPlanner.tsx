/**
 * Planning one day in place, under the hub's calendar: tap a day ahead and this opens under the
 * week. Same pieces as the weekly wizard (your routines first, then the split's days, Rest; the
 * cardio minutes in blue and, on a lifting day, before or after the lift), and every pick saves
 * at once. "Repeat every week" turns the week, as planned, into the repeating one, and while it
 * repeats a day changed here changes in the repeating week too.
 *
 * Talks to `/api/week-plan/day` (any day from today on, however far ahead).
 */
import { format } from "date-fns"
import { useRef, useState } from "react"
import { ActivityIndicator, StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { PLANNED_CARDIO_PRESETS } from "@/lib/cardio-plan"
import type { CardioPlacement, DayPlanResponse, WeekPlanSlot } from "@/lib/week-plan"
import { planOptions } from "@/lib/week-plan-draft"
import { normalizeSlot } from "@/lib/week-plan"

import { ApiError } from "~/api/client"
import { apiSend, useApi, useLogSaved, queryClient } from "~/data/query"
import { AreaProvider, AreaSegmented } from "~/features/onboarding/parts"
import { LIME } from "~/features/hub/areas/training/palette"
import { CARDIO_BLUE, LiftChoices, PLACEMENTS } from "~/features/plan/WeekPlanner"
import { Toggle } from "~/features/settings/parts"
import { useSession } from "~/session/SessionContext"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, radius, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const pathOf = (date: string) => `/api/week-plan/day?date=${date}`

/** "today", "on Thursday" or, on a rotation, "on D1 (Thu)". */
function dayPhrase(data: DayPlanResponse): string {
  if (data.date === data.today) return "today"
  const weekday = format(parseDayKey(data.date), "EEEE")
  return data.period.mode === "rotation" ? `on ${data.label} (${weekday.slice(0, 3)})` : `on ${weekday}`
}

export function DayPlanner({ date }: { date: string }) {
  const query = useApi<DayPlanResponse>(pathOf(date), { staleTime: 0 })
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const logSaved = useLogSaved()
  // What was just picked, shown before the server answers (and put back if it says no).
  const [pending, setPending] = useState<{ date: string; slot?: WeekPlanSlot; repeat?: boolean } | null>(null)
  const [error, setError] = useState("")
  const sent = useRef(0)

  // The last day's answer stays on screen while this one loads: only this day's counts.
  const data = query.data?.date === date ? query.data : undefined
  if (pending && pending.date !== date) setPending(null)

  if (!data) {
    return (
      <View style={styles.loading}>
        {query.error ? (
          <Press onPress={() => void query.refetch()} hitSlop={8}>
            <T v="xs" c={colors.destructive}>
              {query.error.message || "Couldn’t load that day."} Tap to try again.
            </T>
          </Press>
        ) : (
          <ActivityIndicator color={LIME} />
        )}
      </View>
    )
  }

  const slot = (pending?.date === date && pending.slot) || data.slot
  const repeat = pending?.date === date && pending.repeat !== undefined ? pending.repeat : data.repeat
  const noun = data.period.mode === "rotation" ? "rotation" : "week"
  const options = planOptions(data)
  const lifting = slot.workouts.length > 0

  async function save(change: { slot?: WeekPlanSlot; repeat?: boolean }) {
    const id = ++sent.current
    setError("")
    setPending((current) => ({ ...(current?.date === date ? current : {}), date, ...change }))
    try {
      const saved = await apiSend<DayPlanResponse>("PUT", "/api/week-plan/day", { date, ...change })
      if (id !== sent.current) return
      queryClient.setQueryData(["api", userId, pathOf(date)], saved)
      setPending(null)
      // The calendar's marks, your card and the grade pick it up.
      void logSaved()
    } catch (saveError) {
      if (id !== sent.current) return
      haptic("error")
      setPending(null)
      setError(saveError instanceof ApiError || saveError instanceof Error ? saveError.message : "Couldn’t save that day.")
    }
  }

  const setSlot = (next: WeekPlanSlot) => void save({ slot: normalizeSlot(next) })
  const cardio = slot.cardio
  const custom = cardio != null && !(PLANNED_CARDIO_PRESETS as readonly number[]).includes(cardio.minutes)
  const minuteOptions = [
    { value: 0, label: "None" },
    ...PLANNED_CARDIO_PRESETS.map((minutes) => ({ value: minutes, label: `${minutes}`, sub: "min", accessibilityLabel: `${minutes} minutes` })),
    ...(custom ? [{ value: cardio.minutes, label: `${cardio.minutes}`, sub: "min", accessibilityLabel: `${cardio.minutes} minutes` }] : []),
  ]

  return (
    <View style={styles.root}>
      <AreaProvider step="week" color={LIME}>
        <View style={styles.section}>
          <T v="sm" w="semibold" accessibilityRole="header">
            What are you doing {dayPhrase(data)}?
          </T>
          <LiftChoices
            options={options}
            slot={slot}
            onPick={(option) =>
              setSlot({
                workouts: [{ name: option.name, templateId: option.templateId, focusId: option.focusId }],
                cardio: slot.cardio,
              })
            }
            // A rest day keeps its cardio, as a session of its own.
            onRest={() => setSlot({ workouts: [], cardio: slot.cardio ? { ...slot.cardio, placement: "separate" } : null })}
          />
        </View>
      </AreaProvider>

      <AreaProvider step="week" color={CARDIO_BLUE}>
        <View style={styles.section}>
          <View style={styles.cardioHead}>
            <T v="sm" w="semibold">
              Cardio
            </T>
            <T size={px(11)} c={mutedFg(0.6)}>
              Optional
            </T>
          </View>
          <AreaSegmented
            label={`Cardio ${dayPhrase(data)}`}
            value={cardio?.minutes ?? 0}
            onChange={(minutes) =>
              setSlot({
                workouts: slot.workouts,
                cardio: minutes === 0 ? null : { minutes, placement: cardio?.placement ?? (lifting ? "after" : "separate") },
              })
            }
            options={minuteOptions}
          />
          <Collapse open={cardio != null && lifting}>
            <View style={styles.placement}>
              <AreaSegmented
                label="When the cardio happens"
                value={cardio?.placement ?? "separate"}
                onChange={(placement: CardioPlacement) => {
                  if (cardio) setSlot({ workouts: slot.workouts, cardio: { minutes: cardio.minutes, placement } })
                }}
                options={PLACEMENTS}
              />
            </View>
          </Collapse>
        </View>
      </AreaProvider>

      <Press
        onPress={() => void save({ repeat: !repeat })}
        feedback="select"
        pressedScale={0.985}
        accessibilityRole="switch"
        accessibilityState={{ checked: repeat }}
        accessibilityLabel={`Repeat every ${noun}`}
        style={styles.repeat}
      >
        <View style={styles.repeatText}>
          <T v="sm" w="semibold">
            Repeat every {noun}
          </T>
          <T size={px(11)} c={colors.mutedForeground} style={styles.note}>
            {repeat
              ? `Each new ${noun} fills in like this one, and the bell stops asking.`
              : `Plan this ${noun} once, then turn on to keep it.`}
          </T>
        </View>
        <Toggle value={repeat} onValueChange={(on) => void save({ repeat: on })} label={`Repeat every ${noun}`} />
      </Press>

      {error ? (
        <Animated.View entering={enter.fade} style={styles.error}>
          <T v="xs" c={colors.destructive} accessibilityRole="alert">
            {error}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: sp(5) },
  loading: { minHeight: sp(24), alignItems: "center", justifyContent: "center" },
  section: { gap: sp(3) },
  cardioHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  placement: { paddingTop: sp(1) },
  repeat: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
  },
  repeatText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  note: { lineHeight: px(11) * 1.45 },
  error: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.25),
    backgroundColor: alpha(colors.destructive, 0.06),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
})
