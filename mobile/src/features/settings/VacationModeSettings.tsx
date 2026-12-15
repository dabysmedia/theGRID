/**
 * Vacation mode, set as a window right where it lives (Profile > Program): a small month
 * calendar inside the panel, tap your first day away and then your last. Those days get no
 * grade (pink with a palm tree on calendars and crew cards, "enjoy your time off" in the
 * grade hero) and calorie and weight logging pause; all your data stays visible.
 *
 * A trip can start today or later. One already under way keeps its start (only its last
 * day moves) and can be ended now; one still ahead can be moved or cancelled.
 */
import { addMonths, eachDayOfInterval, endOfMonth, format, startOfMonth } from "date-fns"
import { ChevronLeft, ChevronRight, Palmtree } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { formatDate, parseLocalDate } from "@/lib/utils"
import { dayAfter, type VacationSpan } from "@/lib/vacation-mode"

import { useApi } from "~/data/query"
import { VACATION } from "~/features/hub/areas/grade/palette"
import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError, useSessionRefresh } from "~/features/settings/api"
import { Note, SectionHeading, Small } from "~/features/settings/parts"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** GET /api/user/vacation. */
export interface VacationState {
  today: string
  trip: { startDate: string; endDate: string; underway: boolean } | null
  vacations: VacationSpan[]
}

export const VACATION_PATH = "/api/user/vacation"

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"]
const DESCRIPTION =
  "Your days away get no grade: they show pink with a palm tree on your calendar and to your communities. Calorie and weight logging pause; everything else keeps tracking and all your data stays visible."

const short = (day: string) => format(parseLocalDate(day), "MMM d")
const long = (day: string) => format(parseLocalDate(day), "EEE, MMM d")
const dayCount = (from: string, through: string) =>
  Math.round((parseLocalDate(through).getTime() - parseLocalDate(from).getTime()) / 86_400_000) + 1

/** One line for the trip: Profile's Program row and the panel's banner. */
export function vacationSummary(state: VacationState | null | undefined): string {
  const trip = state?.trip
  if (!trip) return "Off · pause grades while you’re away"
  if (trip.underway) return `On · back ${short(dayAfter(trip.endDate))}`
  return `Planned · ${short(trip.startDate)} – ${short(trip.endDate)}`
}

export function VacationModeSettings({ heading = true }: { heading?: boolean } = {}) {
  const query = useApi<VacationState>(VACATION_PATH)
  const refresh = useSessionRefresh()
  const state = query.data ?? null
  const today = state?.today ?? formatDate(new Date())
  const trip = state?.trip ?? null
  // A trip begun before today keeps its start: those days are already spent away.
  const locked = trip != null && trip.startDate < today

  // The window being picked; null follows the saved trip.
  const [picked, setPicked] = useState<{ start: string | null; end: string | null } | null>(null)
  const start = picked ? picked.start : (trip?.startDate ?? null)
  const end = picked ? picked.end : (trip?.endDate ?? null)
  const changed = picked != null && (picked.start !== trip?.startDate || picked.end !== trip?.endDate)

  const [month, setMonth] = useState<Date | null>(null)
  const shownMonth = month ?? startOfMonth(parseLocalDate(trip?.startDate && !locked ? trip.startDate : today))
  const canGoBack = format(shownMonth, "yyyy-MM") > today.slice(0, 7)

  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; err: boolean } | null>(null)

  const tap = (day: string) => {
    haptic("light")
    setMessage(null)
    // A trip under way keeps its start: only the last day moves.
    if (locked && start) {
      setPicked({ start, end: day < start ? start : day })
      return
    }
    if (!start || end || day < start) setPicked({ start: day, end: null })
    else setPicked({ start, end: day })
  }

  const send = async (body: Record<string, unknown>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      const reply = await request("PATCH", VACATION_PATH, body)
      if (!reply.ok) {
        setMessage({ text: serverError(reply, "Could not save."), err: true })
        haptic("error")
        return
      }
      await refresh()
      setPicked(null)
      setMessage({ text: done, err: false })
      haptic("success")
    } catch {
      setMessage({ text: "Could not save.", err: true })
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    if (!start || !end) return
    void send(
      { startDate: start, endDate: end },
      start <= today ? "You’re on vacation. Enjoy your time off." : `Trip planned. Enjoy it when it comes.`,
    )
  }
  const stop = () =>
    void send({ off: true }, trip?.underway ? "Vacation’s over. Welcome back." : "Trip cancelled.")

  const prompt = !start
    ? "Tap your first day away."
    : !end
      ? "Now tap your last day away."
      : `${short(start)} – ${short(end)} · ${dayCount(start, end)} ${dayCount(start, end) === 1 ? "day" : "days"} · back ${long(dayAfter(end))}`
  const shownMessage = useHeld(message)

  return (
    <View style={styles.block}>
      {heading ? (
        <SectionHeading icon={Palmtree} tone="amber" title="Vacation mode" description={DESCRIPTION} />
      ) : (
        <Small leading="snug">{DESCRIPTION}</Small>
      )}

      {trip && (
        <View style={styles.banner}>
          <Palmtree size={sp(4)} color={VACATION.soft} strokeWidth={2} />
          <Small c={VACATION.soft} style={styles.bannerText}>
            {trip.underway
              ? `On vacation through ${long(trip.endDate)}.`
              : `Trip planned: ${short(trip.startDate)} – ${short(trip.endDate)}.`}
          </Small>
        </View>
      )}

      <View style={styles.calendar}>
        <View style={styles.nav}>
          <Press
            onPress={() => setMonth(addMonths(shownMonth, -1))}
            disabled={!canGoBack}
            accessibilityLabel="Previous month"
            style={[styles.navButton, !canGoBack && styles.dim]}
          >
            <ChevronLeft size={sp(4)} color={colors.foreground} strokeWidth={2} />
          </Press>
          <T size={px(13)} w="semibold" tabular>
            {format(shownMonth, "MMMM yyyy")}
          </T>
          <Press
            onPress={() => setMonth(addMonths(shownMonth, 1))}
            accessibilityLabel="Next month"
            style={styles.navButton}
          >
            <ChevronRight size={sp(4)} color={colors.foreground} strokeWidth={2} />
          </Press>
        </View>
        <RangeMonth first={shownMonth} today={today} start={start} end={end} onTap={tap} />
      </View>

      <Small c={start && end ? VACATION.soft : mutedFg(0.9)} style={styles.prompt}>
        {prompt}
      </Small>

      <View style={styles.actions}>
        <Button
          onPress={save}
          disabled={busy || !start || !end || (!changed && trip != null)}
          loading={busy}
          color={VACATION.fill}
        >
          {trip ? "Save changes" : start && start > today ? "Plan trip" : "Turn on"}
        </Button>
        {trip ? (
          <Button variant="outline" onPress={stop} disabled={busy}>
            {trip.underway ? "End vacation now" : "Cancel trip"}
          </Button>
        ) : picked ? (
          <Button variant="ghost" onPress={() => setPicked(null)} disabled={busy}>
            Clear
          </Button>
        ) : null}
      </View>

      <Reveal open={message != null} gap={BLOCK_GAP}>
        <Note kind={shownMessage?.err ? "err" : "muted"}>{shownMessage?.text}</Note>
      </Reveal>
    </View>
  )
}

/** The panel's month: past days dimmed, the window pink with its two ends solid. */
function RangeMonth({
  first,
  today,
  start,
  end,
  onTap,
}: {
  first: Date
  today: string
  start: string | null
  end: string | null
  onTap: (day: string) => void
}) {
  const days = eachDayOfInterval({ start: first, end: endOfMonth(first) })
  const slots: (Date | null)[] = [...Array.from({ length: (first.getDay() + 6) % 7 }, () => null), ...days]
  while (slots.length % 7) slots.push(null)
  const weeks: (Date | null)[][] = []
  for (let i = 0; i < slots.length; i += 7) weeks.push(slots.slice(i, i + 7))
  const last = end ?? start
  return (
    <View style={styles.grid}>
      <View style={styles.row}>
        {WEEKDAYS.map((day, index) => (
          <View key={index} style={styles.column}>
            <T size={px(10)} c={mutedFg(0.8)} style={styles.weekday}>
              {day}
            </T>
          </View>
        ))}
      </View>
      {weeks.map((week, row) => (
        <View key={row} style={styles.row}>
          {week.map((date, column) => {
            if (!date) return <View key={column} style={styles.column} />
            const day = formatDate(date)
            const past = day < today
            // Past days can't be picked (a trip under way can't end before today either).
            const disabled = past
            const inside = start != null && last != null && day >= start && day <= last
            const isStart = day === start
            const isEnd = day === last
            return (
              <View key={column} style={styles.column}>
                {inside && (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.band,
                      isStart && styles.bandStart,
                      isEnd && styles.bandEnd,
                      (column === 0 || date.getDate() === 1) && styles.bandStart,
                      (column === 6 || day === formatDate(endOfMonth(first))) && styles.bandEnd,
                    ]}
                  />
                )}
                <Press
                  onPress={() => onTap(day)}
                  disabled={disabled}
                  pressedScale={0.9}
                  accessibilityLabel={
                    format(date, "EEEE, MMMM d") +
                    (isStart ? ", first day away" : isEnd ? ", last day away" : inside ? ", away" : "")
                  }
                  accessibilityState={{ selected: inside, disabled }}
                  style={[styles.cell, (isStart || isEnd) && styles.cellEnd]}
                >
                  <T
                    size={px(13)}
                    w={isStart || isEnd || day === today ? "semibold" : "regular"}
                    c={isStart || isEnd ? "#2a0a1c" : past ? mutedFg(0.35) : inside ? VACATION.soft : colors.foreground}
                    tabular
                    style={day === today && !isStart && !isEnd ? styles.today : null}
                  >
                    {date.getDate()}
                  </T>
                </Press>
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}

const BLOCK_GAP = sp(4)
const CELL = sp(9)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(VACATION.fill, 0.3),
    backgroundColor: alpha(VACATION.fill, 0.08),
  },
  bannerText: { flexShrink: 1 },
  calendar: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.02),
    padding: sp(2),
    gap: sp(1),
  },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  navButton: { width: sp(9), height: sp(9), alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  dim: { opacity: 0.3 },
  grid: { gap: sp(0.5) },
  row: { flexDirection: "row" },
  column: { width: `${100 / 7}%`, height: CELL, alignItems: "center", justifyContent: "center" },
  weekday: { textAlign: "center" },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    top: sp(0.5),
    bottom: sp(0.5),
    backgroundColor: alpha(VACATION.fill, 0.2),
  },
  bandStart: { left: sp(0.5), borderTopLeftRadius: CELL, borderBottomLeftRadius: CELL },
  bandEnd: { right: sp(0.5), borderTopRightRadius: CELL, borderBottomRightRadius: CELL },
  cell: {
    width: CELL - sp(1),
    height: CELL - sp(1),
    borderRadius: CELL,
    alignItems: "center",
    justifyContent: "center",
  },
  cellEnd: { backgroundColor: VACATION.fill },
  today: { textDecorationLine: "underline", textDecorationColor: alpha(colors.primary, 0.7) },
  prompt: { textAlign: "center", minHeight: rem(1) },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
