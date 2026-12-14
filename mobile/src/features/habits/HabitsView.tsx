/**
 * Habits: today's count, then one card per habit with its tick, streaks and the
 * month's calendar. Port of src/components/hub/HabitsPanel.tsx (and the
 * PageHeroStrip it opens with). Ticking is optimistic: the card changes under
 * the finger and the server catches up.
 *
 * As on the web it takes over the hub rather than being a screen of its own:
 * the hub shows it in place of its feed, under its floating header (see
 * HubScreen and features/hub/hubView), the way it shows the profile. It
 * arrives from the top down on its own timeline (features/profile/cascade):
 * its strip first, the header's Habits glyph flown into it
 * (features/hub/Flight), then its cards, row by row. It is built ahead, out of
 * sight, and kept, so it opens where it was left.
 */
import { useQueryClient } from "@tanstack/react-query"
import { eachDayOfInterval, endOfMonth, format, getDay, startOfMonth } from "date-fns"
import { Check, CheckSquare, Flame, Pencil, Plus, TrendingUp, Trophy } from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentType } from "react"
import { ActivityIndicator, StyleSheet, View } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated"

import { apiSend, useApi, useLogSaved } from "~/data/query"
import { Landed } from "~/features/hub/Flight"
import { CARD_PAD, PHOTO_SPOT, VIEW_TOP } from "~/features/hub/viewCard"
import { HabitFormSheet, type HabitFormTarget } from "~/features/habits/HabitFormSheet"
import {
  HABIT_COLOR,
  ICON_MAP,
  dateKey,
  getLongestStreak,
  getMonthRate,
  getStreak,
  withToggled,
  type Habit,
} from "~/features/habits/model"
import { CASCADE, Cascade, ViewCascade, cascadeRow } from "~/features/profile/cascade"
import { TW_EASE, TintSwap, ValueChange } from "~/features/profile/motion"
import { messageOf } from "~/features/profile/data"
import { Btn, Enter, Note, Panel, SectionTitle, leading, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { ArrivalProvider, Defer } from "~/ui/Defer"
import { haptic } from "~/ui/haptics"
import { useIdleValue } from "~/ui/idle"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T } from "~/ui/Text"
import { enter, exit, layout, useTimedValue } from "~/ui/motion"

const ORANGE_400 = "#fb923c"
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]
/** The tick and the day square fill with the habit colour (`transition-colors duration-300`). */
const TICK = { duration: 300, easing: TW_EASE, reduceMotion: ReduceMotion.System }

type ViewProps = {
  /** The height of the hub's floating header: the content starts below it and scrolls up under it. */
  topInset: number
  /** Receives the scroll offset, for the header's frost and the glyph's flight. */
  scrollY: SharedValue<number>
  /** Habits' timeline, 0 (the feed) to 1. */
  reveal: SharedValue<number>
  /** When it was first shown (null until then: its late parts are built only while the app is idle). */
  arrivedAt: number | null
  /** Whether it is the view in front (or on its way in). */
  active: boolean
}

/** Habits as the hub shows it. */
export function HabitsView({ arrivedAt, reveal, active, topInset, scrollY }: ViewProps) {
  const user = useUser()
  // Put away, it catches up with a new day only while the app is idle, so a day picked on the hub costs
  // nothing here; and opening or closing it renders nothing below this unless the day has moved on.
  const liveDate = useActiveDate().activeDate
  const idleDate = useIdleValue(liveDate)
  return (
    <ArrivalProvider value={arrivedAt}>
      <ViewCascade reveal={reveal}>
        {/* Another profile signed in starts afresh, at the top. */}
        <HabitTracker
          key={user.id}
          userId={user.id}
          activeDate={active ? liveDate : idleDate}
          topInset={topInset}
          scrollY={scrollY}
          reveal={reveal}
        />
      </ViewCascade>
    </ArrivalProvider>
  )
}

function HabitTracker({
  userId,
  activeDate,
  topInset,
  scrollY,
  reveal,
}: Pick<ViewProps, "topInset" | "scrollY" | "reveal"> & { userId: string; activeDate: string }) {
  const client = useQueryClient()
  const logSaved = useLogSaved()
  const query = useApi<Habit[]>("/api/habits")
  const [form, setForm] = useState<HabitFormTarget>({ habit: null, seq: 0 })
  const [formOpen, setFormOpen] = useState(false)
  const [error, setError] = useState("")
  /** Ticks still on their way to the server: the list is only re-read once they have all landed. */
  const inFlight = useRef(0)

  const habits = query.data ?? []
  const loading = query.data == null && query.isLoading
  const failed = query.data == null && query.error != null
  const cacheKey = ["api", userId, "/api/habits"]
  const setHabits = (update: (previous: Habit[]) => Habit[]) =>
    client.setQueryData<Habit[]>(cacheKey, (previous) => update(previous ?? []))

  const openForm = (habit: Habit | null) => {
    setForm((current) => ({ habit, seq: current.seq + 1 }))
    setFormOpen(true)
  }

  const todayStr = activeDate
  const todayRealStr = dateKey(new Date())
  const reference = new Date(todayStr + "T12:00:00")
  const calendarMonth = eachDayOfInterval({ start: startOfMonth(reference), end: endOfMonth(reference) })
  const firstDayOffset = getDay(calendarMonth[0])

  const completionMap = new Map<string, Set<string>>()
  for (const habit of habits) completionMap.set(habit.id, new Set(habit.completions.map((c) => dateKey(c.date))))
  const doneCount = habits.filter((habit) => completionMap.get(habit.id)?.has(todayStr)).length
  const totalCount = habits.length
  let bestStreak = 0
  for (const habit of habits) bestStreak = Math.max(bestStreak, getStreak(habit.completions))

  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })

  async function toggleHabit(habit: Habit) {
    const completing = !completionMap.get(habit.id)?.has(todayStr)
    const flip = (list: Habit[]) => list.map((h) => (h.id === habit.id ? withToggled(h, todayStr) : h))
    // The day's set is complete with this tick: the stronger tap.
    haptic(completing && doneCount + 1 === totalCount ? "success" : "light")
    setError("")
    inFlight.current += 1
    void client.cancelQueries({ queryKey: cacheKey })
    setHabits(flip)
    try {
      await apiSend("POST", "/api/habits/complete", { habitId: habit.id, date: todayStr })
    } catch (caught) {
      setHabits(flip)
      haptic("error")
      setError(messageOf(caught, `Could not update ${habit.name}.`, "Could not reach the server. Try again."))
    } finally {
      inFlight.current -= 1
      if (inFlight.current === 0) void logSaved()
    }
  }

  return (
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[styles.content, { paddingTop: topInset + VIEW_TOP }]}
      scrollIndicatorInsets={{ top: topInset }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Cascade at={CASCADE.card}>
        <HeroStrip
          reveal={reveal}
          value={totalCount === 0 ? "—" : `${doneCount}`}
          unit={totalCount === 0 ? undefined : `/ ${totalCount}`}
          hint={totalCount === 0 ? "add a habit" : "complete"}
          metrics={[
            { label: "Habits", value: String(totalCount) },
            { label: "Best streak", value: bestStreak > 0 ? `${bestStreak}d` : "—" },
            {
              label: "Done today",
              value: totalCount === 0 ? "—" : `${Math.round((doneCount / Math.max(totalCount, 1)) * 100)}%`,
            },
          ]}
        />
      </Cascade>

      {loading ? (
        <Enter at={FIRST_ROW}>
          <View style={styles.loading} accessibilityLabel="Loading habits">
            <ActivityIndicator color={colors.primary} />
          </View>
        </Enter>
      ) : failed ? (
        <Enter at={FIRST_ROW}>
          <Panel style={styles.empty}>
            <T v="hudCaption" c={colors.mutedForeground} style={styles.emptyText}>
              Could not load habits.
            </T>
            <Btn variant="outline" onPress={() => void query.refetch()}>
              Retry
            </Btn>
          </Panel>
        </Enter>
      ) : habits.length === 0 ? (
        <Enter at={FIRST_ROW}>
          <Panel style={styles.empty}>
            <CheckSquare size={sp(7)} color={mutedFg(0.3)} strokeWidth={2} />
            <T v="hudCaption" c={colors.mutedForeground} style={styles.emptyText}>
              No habits yet. Add your first one to start a streak.
            </T>
            <Btn icon={Plus} onPress={() => openForm(null)}>
              New habit
            </Btn>
          </Panel>
        </Enter>
      ) : (
        <View style={styles.list}>
          <Enter at={FIRST_ROW} style={styles.listHeader}>
            <SectionTitle>Today&apos;s checklist</SectionTitle>
            <Press
              onPress={() => openForm(null)}
              accessibilityLabel="New habit"
              hitSlop={8}
              pressedOpacity={0.7}
              style={styles.newButton}
            >
              <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
              <T size={text.sm} w="medium" c={colors.primary} style={{ lineHeight: leading.snug(text.sm) }}>
                New
              </T>
            </Press>
          </Enter>
          {error ? (
            <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
              <Note kind="error">{error}</Note>
            </Animated.View>
          ) : null}
          {habits.map((habit, index) => (
            // The first card is built with the view; the rest a part at a time (while the app is idle, built ahead).
            <Defer key={habit.id} immediate={index === 0}>
            <Animated.View exiting={exit.row} layout={layout.smooth}>
            <Enter delay={index * 40} at={cascadeRow(index + 1)}>
              <HabitCard
                habit={habit}
                dates={completionMap.get(habit.id) ?? new Set<string>()}
                todayStr={todayStr}
                todayRealStr={todayRealStr}
                calendarMonth={calendarMonth}
                firstDayOffset={firstDayOffset}
                onToggle={() => void toggleHabit(habit)}
                onEdit={() => openForm(habit)}
              />
            </Enter>
            </Animated.View>
            </Defer>
          ))}
        </View>
      )}

      <HabitFormSheet
        open={formOpen}
        target={form}
        onClose={() => setFormOpen(false)}
        onCreated={(habit) => setHabits((previous) => [...previous, habit])}
        onUpdated={(habit) => setHabits((previous) => previous.map((h) => (h.id === habit.id ? habit : h)))}
        onDeleted={(id) => {
          setHabits((previous) => previous.filter((h) => h.id !== id))
          void logSaved()
        }}
      />
    </Animated.ScrollView>
  )
}

/** Where the first row under the strip comes in on the timeline. */
const FIRST_ROW = cascadeRow(0)

/** The strip's icon, at the profile photo's size: the header's Habits glyph lands here. */
export function HabitsMark() {
  return (
    <View style={styles.heroIcon}>
      <CheckSquare size={sp(6)} color={HABIT_COLOR} strokeWidth={2} />
    </View>
  )
}

/** The page's opening strip: the icon, today's count and three small stats. */
function HeroStrip({
  reveal,
  value,
  unit,
  hint,
  metrics,
}: {
  reveal: SharedValue<number>
  value: string
  unit?: string
  hint: string
  metrics: { label: string; value: string }[]
}) {
  return (
    <Panel accent={HABIT_COLOR} style={styles.hero}>
      <View style={styles.heroGlow} pointerEvents="none" />
      <View
        style={styles.heroTop}
        accessible
        accessibilityLabel={`Habits today: ${value}${unit ? ` ${unit.replace("/", "of")}` : ""} ${hint}`}
      >
        {/* The glyph is the header's, flown here: it shows once the flight has landed, in the photo's spot. */}
        <Landed reveal={reveal} style={styles.heroMark}>
          <HabitsMark />
        </Landed>
        <View style={styles.heroText}>
          <T size={text.xs} w="medium" c={colors.mutedForeground} style={styles.heroEyebrow}>
            Habits · Today
          </T>
          <View style={styles.heroValueRow}>
            <ValueChange value={value}>
              <T size={text["3xl"]} w="bold" tabular style={styles.heroValue}>
                {value}
              </T>
            </ValueChange>
            {unit ? <T v="hudUnit">{unit}</T> : null}
            <T v="hudCaption">{hint}</T>
          </View>
        </View>
      </View>
      <View style={styles.heroMetrics}>
        {metrics.map((metric) => (
          <View key={metric.label} style={styles.metric} accessible accessibilityLabel={`${metric.label}: ${metric.value}`}>
            <T v="hudMicro" numberOfLines={1} style={styles.metricLabel}>
              {metric.label}
            </T>
            <ValueChange value={metric.value}>
              <T v="hudStat" size={text.lg} style={{ lineHeight: leading.tight(text.lg) }}>
                {metric.value}
              </T>
            </ValueChange>
          </View>
        ))}
      </View>
    </Panel>
  )
}

function HabitCard({
  habit,
  dates,
  todayStr,
  todayRealStr,
  calendarMonth,
  firstDayOffset,
  onToggle,
  onEdit,
}: {
  habit: Habit
  dates: Set<string>
  todayStr: string
  todayRealStr: string
  calendarMonth: Date[]
  firstDayOffset: number
  onToggle: () => void
  onEdit: () => void
}) {
  const Icon = ICON_MAP[habit.icon] ?? CheckSquare
  const done = dates.has(todayStr)
  const streak = getStreak(habit.completions)
  const best = getLongestStreak(habit.completions)
  const monthRate = getMonthRate(habit.completions, calendarMonth, todayRealStr)

  // The month as rows of seven slots; the leading and trailing gaps are empty.
  const slots: (Date | null)[] = [...Array.from({ length: firstDayOffset }, () => null), ...calendarMonth]
  while (slots.length % 7 !== 0) slots.push(null)
  const weeks = Array.from({ length: slots.length / 7 }, (_, row) => slots.slice(row * 7, row * 7 + 7))
  const doneThisMonth = calendarMonth.filter((day) => dates.has(dateKey(day))).length

  return (
    <Panel accent={habit.color} style={styles.card}>
      <View style={styles.cardRow}>
        <Tick done={done} color={habit.color} icon={Icon} name={habit.name} onToggle={onToggle} />

        <View style={styles.cardText}>
          <TintSwap
            on={done}
            duration={300}
            render={(struck) => (
              <T
                size={text.sm}
                w="semibold"
                c={struck ? mutedFg(0.5) : colors.foreground}
                numberOfLines={1}
                style={[styles.name, struck ? styles.nameDone : null]}
              >
                {habit.name}
              </T>
            )}
          />
          <View style={styles.stats}>
            <LayoutAnimationConfig skipEntering>
              {streak > 0 && (
                <Animated.View
                  key="streak"
                  entering={enter.fade}
                  layout={layout.smooth}
                  style={styles.stat}
                  accessible
                  accessibilityLabel={`${streak} day streak`}
                >
                  <Flame size={sp(3)} color={ORANGE_400} strokeWidth={2} />
                  <ValueChange value={streak}>
                    <T v="hudCaption" c={fg(0.8)} tabular>
                      {streak}d
                    </T>
                  </ValueChange>
                </Animated.View>
              )}
              {best > 0 && (
                <Animated.View
                  key="best"
                  entering={enter.fade}
                  layout={layout.smooth}
                  style={styles.stat}
                  accessible
                  accessibilityLabel={`Best streak ${best} days`}
                >
                  <Trophy size={sp(3)} color={mutedFg(0.55)} strokeWidth={2} />
                  <ValueChange value={best}>
                    <T v="hudCaption" c={mutedFg(0.55)} tabular>
                      {best}d best
                    </T>
                  </ValueChange>
                </Animated.View>
              )}
              <Animated.View
                key="month"
                layout={layout.smooth}
                style={styles.stat}
                accessible
                accessibilityLabel={`${monthRate}% of this month`}
              >
                <TrendingUp size={sp(3)} color={colors.primary} strokeWidth={2} />
                <ValueChange value={monthRate}>
                  <T v="hudCaption" w="semibold" c={colors.primary} tabular>
                    {monthRate}%
                  </T>
                </ValueChange>
              </Animated.View>
            </LayoutAnimationConfig>
          </View>
        </View>

        <Press onPress={onEdit} accessibilityLabel={`Edit ${habit.name}`} pressedOpacity={0.6} style={styles.edit}>
          <Pencil size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
        </Press>
      </View>

      <View
        style={styles.calendar}
        accessible
        accessibilityLabel={`${format(calendarMonth[0], "MMMM")}: done on ${doneThisMonth} of ${calendarMonth.length} days`}
      >
        <View style={styles.week}>
          {WEEKDAYS.map((day, i) => (
            <T key={i} v="hudMicro" c={mutedFg(0.35)} style={styles.weekday}>
              {day}
            </T>
          ))}
        </View>
        {weeks.map((week, row) => (
          <View key={row} style={styles.week}>
            {week.map((day, column) => {
              if (!day) return <View key={`gap-${column}`} style={styles.daySlot} />
              const dk = dateKey(day)
              const isDone = dates.has(dk)
              const isActive = dk === todayStr
              const isFuture = dk > todayRealStr
              if (isActive) return <ActiveDay key={dk} label={format(day, "d")} done={isDone} color={habit.color} />
              return (
                <View
                  key={dk}
                  style={[
                    styles.daySlot,
                    styles.day,
                    !isDone && !isFuture ? styles.dayOpen : null,
                    isActive && !isDone ? styles.dayActive : null,
                    isDone ? { backgroundColor: habit.color } : null,
                  ]}
                >
                  <T
                    size={px(10)}
                    w={isDone || isActive ? "bold" : "regular"}
                    c={isDone ? colors.white : isFuture ? mutedFg(0.15) : colors.foreground}
                    tabular
                    style={styles.dayText}
                  >
                    {format(day, "d")}
                  </T>
                </View>
              )
            })}
          </View>
        ))}
      </View>
    </Panel>
  )
}

/**
 * The tick: the habit colour floods in over its tinted square and the check
 * takes the icon's place (`transition-[background-color,border-color,color] duration-300`).
 */
function Tick({
  done,
  color,
  icon: Icon,
  name,
  onToggle,
}: {
  done: boolean
  color: string
  icon: ComponentType<{ size: number; color: string; strokeWidth: number }>
  name: string
  onToggle: () => void
}) {
  const p = useTimedValue(done ? 1 : 0, TICK)
  const fill = useAnimatedStyle(() => ({ opacity: p.value }))
  const check = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.8 + p.value * 0.2 }] }))
  const glyph = useAnimatedStyle(() => ({ opacity: 1 - p.value }))
  return (
    <Press
      onPress={onToggle}
      feedback={false}
      pressedScale={0.9}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={done ? `Uncheck ${name}` : `Complete ${name}`}
      style={styles.tick}
    >
      <View style={[styles.tickLayer, { backgroundColor: alpha(color, 0.082), borderColor: alpha(color, 0.2) }]} />
      <Animated.View style={[styles.tickLayer, { backgroundColor: color, borderColor: "transparent" }, fill]} />
      <Animated.View style={[styles.tickGlyph, glyph]}>
        <Icon size={sp(4)} color={color} strokeWidth={1.8} />
      </Animated.View>
      <Animated.View style={[styles.tickGlyph, check]}>
        <Check size={sp(5)} color={colors.white} strokeWidth={3} />
      </Animated.View>
    </Press>
  )
}

/** The viewed day in the month grid: its open square and ring give way to the habit colour when ticked. */
function ActiveDay({ label, done, color }: { label: string; done: boolean; color: string }) {
  const p = useTimedValue(done ? 1 : 0, TICK)
  const fill = useAnimatedStyle(() => ({ opacity: p.value }))
  return (
    <View style={[styles.daySlot, styles.day, styles.dayOpen, styles.dayActive]}>
      <Animated.View style={[styles.dayFill, { backgroundColor: color }, fill]} />
      <T size={px(10)} w="bold" c={done ? colors.white : colors.foreground} tabular style={styles.dayText}>
        {label}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingBottom: sp(16), gap: sp(6) },
  loading: { alignItems: "center", justifyContent: "center", paddingVertical: sp(12) },
  empty: { alignItems: "center", padding: sp(8), gap: sp(4) },
  emptyText: { textAlign: "center", marginTop: -sp(1) },
  list: { gap: sp(2.5) },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(0.5),
  },
  newButton: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(2.5),
    borderRadius: radius.xl,
  },
  // Its padding (and the panel's hairline) place the icon where the profile's photo sits (PHOTO_SPOT).
  hero: { padding: CARD_PAD, gap: sp(4) },
  heroGlow: {
    position: "absolute",
    right: -sp(8),
    top: -sp(8),
    width: sp(32),
    height: sp(32),
    borderRadius: radius.full,
    backgroundColor: alpha(HABIT_COLOR, 0.07),
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: sp(4) },
  // At the row's top, whatever the text beside it.
  heroMark: { alignSelf: "flex-start" },
  heroIcon: {
    width: PHOTO_SPOT.size,
    height: PHOTO_SPOT.size,
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(HABIT_COLOR, 0.2),
    backgroundColor: alpha(HABIT_COLOR, 0.078),
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: { flex: 1, minWidth: 0 },
  heroEyebrow: { lineHeight: leading.snug(text.xs), marginBottom: sp(1) },
  heroValueRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(2), rowGap: sp(0.5) },
  heroValue: { lineHeight: text["3xl"], letterSpacing: text["3xl"] * -0.025 },
  heroMetrics: { flexDirection: "row", gap: sp(2) },
  metric: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  metricLabel: { marginBottom: sp(1) },
  card: { padding: sp(3.5), gap: sp(3) },
  cardRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  tick: {
    width: sp(11),
    height: sp(11),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  // Over the tick's own transparent border, so the colour reaches its edge.
  tickLayer: { position: "absolute", left: -1, top: -1, right: -1, bottom: -1, borderRadius: radius["2xl"], borderWidth: 1 },
  tickGlyph: { position: "absolute", alignItems: "center", justifyContent: "center" },
  cardText: { flex: 1, minWidth: 0 },
  name: { lineHeight: leading.snug(text.sm), letterSpacing: text.sm * 0.025 },
  nameDone: { textDecorationLine: "line-through" },
  stats: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(2.5), rowGap: sp(1), marginTop: sp(1) },
  stat: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  edit: { width: sp(11), height: sp(11), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  calendar: { gap: sp(1) },
  week: { flexDirection: "row", gap: sp(1) },
  weekday: { flex: 1, textAlign: "center", paddingBottom: sp(0.5) },
  daySlot: { flex: 1, height: sp(7) },
  day: { borderRadius: radius.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "transparent" },
  dayOpen: { backgroundColor: white(0.03) },
  dayActive: { borderColor: alpha(colors.primary, 0.4) },
  dayFill: { position: "absolute", left: -1, top: -1, right: -1, bottom: -1, borderRadius: radius.md },
  dayText: { lineHeight: px(10) },
})
