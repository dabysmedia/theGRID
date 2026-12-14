/**
 * Daily grade: the first thing on the hub. The day's grade with what lifts it
 * and your own day, the crew leaderboard grown from the rank chip, and the
 * grade calendar (week or month), which also plans future days. Port of
 * `HubGradeHero` in HubGradeHero.tsx and its FeedSection in WeeklyHero.tsx.
 */
import { eachDayOfInterval, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns"
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Dumbbell,
  Flame,
  Footprints,
  Sparkles,
  Trophy,
} from "lucide-react-native"
import { useEffect, useId, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { plannedCardioText } from "@/lib/cardio-plan"
import { trainingTotals } from "@/lib/community"
import { gradeSuggestionLabel, type GradeSuggestion } from "@/lib/grade-suggestion"
import type { DailyGrade } from "@/lib/grid-progress"
import { canShiftMonthForward, shiftViewedMonth } from "@/lib/viewed-date"

import { GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import { GradeEmblem } from "~/features/hub/areas/grade/GradeEmblem"
import { GradeRulesInfo } from "~/features/hub/areas/grade/GradeRules"
import { Leaderboard } from "~/features/hub/areas/grade/Leaderboard"
import { MemberCard } from "~/features/hub/areas/grade/MemberCard"
import { useGradeModel, type GradeModel } from "~/features/hub/areas/grade/model"
import { MonthGrid, MonthNav } from "~/features/hub/areas/grade/MonthGrid"
import { round, trainingDayStyle } from "~/features/hub/areas/grade/palette"
import {
  ColorLayer,
  cssEase,
  FadeLayer,
  Rule,
  SlideLine,
  TrainingFill,
  twEase,
  useToggleTurn,
  ValueChange,
} from "~/features/hub/areas/grade/parts"
import { PlanDay } from "~/features/hub/areas/grade/PlanDay"
import { FeedLeaveRow, FeedSection } from "~/features/hub/feed/Feed"
import { Pop } from "~/features/hub/feed/marks"
import { dayKeyOf, parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, px, rem, sp, tint, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T } from "~/features/hub/areas/grade/Text"

const GRADE_LINE: Record<DailyGrade, string> = {
  S: "Full combo. Everything landed.",
  A: "Strong day.",
  B: "Solid. One more push for an A.",
  C: "On the board. Keep building.",
  F: "Nothing counted yet.",
}

/** The feed's gap between areas; the crew title sits closer to the calendar than that. */
const FEED_GAP = rem(2.25)
/** The calendar's scroll motion, row by row as each reaches the top: its header lines, then its days (the crew card's lines and week tiles). */
const CALENDAR_LINES = { index: 0, step: 0.08, span: 0.64 }
const CALENDAR_DAYS = { step: 0.07, span: 0.42 }

export function GradeArea() {
  const model = useGradeModel()
  // Your own month is the grade calendar's: your name in the hero opens it too.
  const [monthOpen, setMonthOpen] = useState(false)
  return (
    // The calendar is the area's detail. Its card stays put as it scrolls away,
    // and each row on it recedes as that row reaches the top of the feed, the
    // way the crew's cards below it do: what goes is always what is leaving.
    <FeedSection
      label="Daily grade"
      style={styles.section}
      fold={false}
      leaveUnder
      detail={<GradeCalendar model={model} monthOpen={monthOpen} onToggleMonth={() => setMonthOpen((open) => !open)} />}
    >
      <GradeHero model={model} monthOpen={monthOpen} onToggleMonth={() => setMonthOpen((open) => !open)} />
    </FeedSection>
  )
}

/* ── Grade ──────────────────────────────────────────────────────────────── */

function GradeHero({
  model,
  monthOpen,
  onToggleMonth,
}: {
  model: GradeModel
  monthOpen: boolean
  onToggleMonth: () => void
}) {
  const { community, planning, viewingToday, selected, grade, color, mine, members, me, next, cue } = model
  // The crew leaderboard grows inside the hero from its rank chip.
  const [boardOpen, setBoardOpen] = useState(false)
  const hasBoard = community?.standings != null && members.length > 1
  const turn = useToggleTurn(boardOpen)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  const chipText = tint(color, 55)

  return (
    <View style={styles.hero}>
      <HeroWash color={color} />
      <View style={styles.heroRow}>
        <GradeEmblem grade={grade} fraction={planning ? 0 : model.xp / Math.max(model.maxXp, 1)} color={color} />
        <View style={styles.heroText}>
          <View style={styles.eyebrowRow}>
            <T v="hudMicro" numberOfLines={1} style={styles.eyebrow}>
              {planning ? "Planning" : viewingToday ? "Today’s grade" : format(selected, "EEE, MMM d")}
            </T>
            {!planning && <GradeRulesInfo />}
          </View>
          {planning ? (
            <>
              <T v="lg" w="semibold" style={styles.planTitle}>
                {format(selected, "EEEE, MMM d")}
              </T>
              <T v="xs" c={colors.mutedForeground} style={styles.planNote}>
                Set up the workout and cardio for this day below.
              </T>
            </>
          ) : (
            <>
              <View
                style={styles.xpRow}
                accessible
                accessibilityLabel={
                  model.snapshotReady ? `${Math.round(model.xp)} of ${model.maxXp} XP` : "Loading the day’s XP"
                }
              >
                <ValueChange value={model.snapshotReady ? Math.round(model.xp) : "none"}>
                  <T size={rem(1.75)} w="semibold" tabular style={styles.xp}>
                    {model.snapshotReady ? Math.round(model.xp) : "—"}
                  </T>
                </ValueChange>
                <T v="xs" c={colors.mutedForeground}>
                  / {model.maxXp} XP
                </T>
              </View>
              <T size={px(13)} w="medium" c={fg(0.85)} style={styles.gradeLine}>
                {grade ? GRADE_LINE[grade] : "Log something to earn a grade."}
              </T>
              {hasBoard && (
                <Press
                  onPress={() => setBoardOpen((open) => !open)}
                  accessibilityLabel={boardOpen ? "Hide the leaderboard" : "Show the leaderboard"}
                  accessibilityState={{ expanded: boardOpen }}
                  hitSlop={{ top: 6, bottom: 6 }}
                  style={styles.rankChip}
                >
                  {/* .hub-rank-chip: its wash and border ease over 200ms as the board opens and closes. */}
                  <ColorLayer
                    bg={wash(color, boardOpen ? 18 : 9)}
                    border={wash(color, boardOpen ? 45 : 28)}
                    duration={200}
                    easing={cssEase}
                    style={styles.rankChipFace}
                  />
                  <Trophy size={sp(3.5)} color={chipText} strokeWidth={2} />
                  <T size={px(11)} c={chipText} numberOfLines={1} style={styles.rankText}>
                    {mine ? (
                      <>
                        <T size={px(11)} w="semibold" c={chipText} tabular>
                          #{mine.rank}
                        </T>{" "}
                        of {members.length} {viewingToday ? "today" : "that day"}
                      </>
                    ) : (
                      "Leaderboard"
                    )}
                  </T>
                  <Animated.View style={chevron}>
                    <ChevronDown size={sp(3.5)} color={chipText} strokeWidth={2} />
                  </Animated.View>
                </Press>
              )}
            </>
          )}
        </View>
      </View>

      {hasBoard && community && (
        // Mounts on first open (its bars grow in) and then stays.
        <Collapse open={boardOpen} lazy duration={420}>
          <Leaderboard standings={community.standings} members={members} userId={model.userId} />
        </Collapse>
      )}

      {next && <NextGradeRow suggestion={next} />}
      {!next && !planning && cue && (
        <View style={styles.block}>
          <Rule />
          <T v="xs" c={colors.mutedForeground} style={styles.cue}>
            {cue}
          </T>
        </View>
      )}

      {/* Your own day, as on your crew card but without a card of its own. */}
      {!planning && (
        <View style={styles.block}>
          <Rule />
          <View style={styles.own}>
            {community && me ? (
              <MemberCard
                index={0}
                member={me}
                entry={model.myEntry}
                today={viewingToday}
                result={mine}
                week={model.week}
                days={community.days}
                planEditor={
                  model.planTarget
                    ? {
                        target: model.planTarget,
                        date: model.activeDate,
                        userId: model.userId,
                        trainingSplit: model.user.trainingSplit,
                        timeZone: model.timeZone,
                      }
                    : null
                }
                headerAction={{
                  label: monthOpen ? "Show this week in the grade calendar" : "Show your month",
                  open: monthOpen,
                }}
                onToggle={onToggleMonth}
                bare
              />
            ) : model.error ? (
              <T v="xs" c={colors.mutedForeground} accessibilityRole="alert" style={styles.unavailable}>
                Your activity is unavailable right now. Pull down to try again.
              </T>
            ) : (
              <View style={styles.skeleton} accessible accessibilityLabel="Loading your activity" />
            )}
          </View>
        </View>
      )}
    </View>
  )
}

/** The hero's wash: the grade's colour from the top-left corner, a fainter echo from the bottom right. */
function HeroWash({ color }: { color: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={`heroA${id}`} cx="0" cy="0" r="1.2" gradientTransform="scale(1 1.25)" gradientUnits="objectBoundingBox">
          <Stop offset="0" stopColor={color} stopOpacity={0.17} />
          <Stop offset="0.58" stopColor={color} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`heroB${id}`} cx="1" cy="1" r="0.9" gradientTransform="translate(1 1) scale(1 1.3333) translate(-1 -1)" gradientUnits="objectBoundingBox">
          <Stop offset="0" stopColor={color} stopOpacity={0.07} />
          <Stop offset="0.62" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#heroB${id})`} />
      <Rect width="100%" height="100%" fill={`url(#heroA${id})`} />
    </Svg>
  )
}

/** What gets you the next grade: the cheapest thing still to add today. */
function NextGradeRow({ suggestion }: { suggestion: GradeSuggestion }) {
  const label = gradeSuggestionLabel(suggestion)
  const kind =
    suggestion.kind !== "combo"
      ? suggestion.kind
      : suggestion.workout
        ? "workout"
        : suggestion.cardioMinutes > 0
          ? "cardio"
          : suggestion.steps > 0
            ? "steps"
            : "food"
  const Icon = kind === "steps" ? Footprints : kind === "cardio" ? Activity : kind === "food" ? Flame : Dumbbell
  return (
    <View
      style={styles.next}
      accessible
      accessibilityLabel={`Next grade: ${label} gets you grade ${suggestion.grade}`}
    >
      <Icon size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      <View style={styles.nextText}>
        <View style={styles.nextEyebrow}>
          <Sparkles size={sp(2.5)} color={colors.mutedForeground} strokeWidth={2} />
          <T size={px(10)} w="semibold" c={colors.mutedForeground} style={styles.nextCaps}>
            NEXT GRADE
          </T>
        </View>
        <T v="xs" c={fg(0.85)} style={styles.nextLabel}>
          {label}
        </T>
      </View>
      <ArrowRight size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
      <GradeLetterBadge grade={suggestion.grade} size={sp(7)} radius={round.lg} letter={rem(1)} />
    </View>
  )
}

/* ── Calendar ───────────────────────────────────────────────────────────── */

function GradeCalendar({
  model,
  monthOpen,
  onToggleMonth,
}: {
  model: GradeModel
  monthOpen: boolean
  onToggleMonth: () => void
}) {
  const { activeDate, setActiveDate, today, selected, planning, dayInfo } = model
  const first = startOfMonth(selected)
  const changeMonth = (n: number) => {
    if (n > 0 && !canShiftMonthForward(activeDate, today)) return
    setActiveDate(shiftViewedMonth(activeDate, n, today))
  }
  const weekDays = eachDayOfInterval({
    start: startOfWeek(selected, { weekStartsOn: 1 }),
    end: endOfWeek(selected, { weekStartsOn: 1 }),
  })
  const turn = useToggleTurn(monthOpen)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  const planDate = useHeldPlanDate(planning, activeDate)

  return (
    <View style={styles.calendar}>
      {/* As each row reaches the top it plays out, the way the crew's cards do: the title and
          the toggle slide off to their sides, the days pop away. */}
      <FeedLeaveRow style={styles.calendarHead}>
        <SlideLine {...CALENDAR_LINES} style={styles.calendarTitle}>
          <CalendarDays size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.calendarTitleText}>
            {monthOpen ? "Grade calendar" : format(selected, "MMMM yyyy")}
          </T>
        </SlideLine>
        <SlideLine {...CALENDAR_LINES} from="right">
        <Press
          onPress={onToggleMonth}
          accessibilityState={{ expanded: monthOpen }}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.calendarToggle}
        >
          <T size={px(11)} w="medium" c={fg(0.85)}>
            {monthOpen ? "Week" : "Month"}
          </T>
          <Animated.View style={chevron}>
            <ChevronDown size={sp(3.5)} color={fg(0.85)} strokeWidth={2} />
          </Animated.View>
        </Press>
        </SlideLine>
      </FeedLeaveRow>

      {/* This week. The corner grades hang over the cells: room for them inside the clip. */}
      <Collapse open={!monthOpen} duration={420} style={styles.clip}>
        <FeedLeaveRow style={styles.week} accessibilityLabel="This week">
          {weekDays.map((date, index) => {
            const day = dayKeyOf(date)
            const info = dayInfo(day)
            const { workouts, cardioMinutes } = trainingTotals([info.entry])
            const tone = trainingDayStyle(workouts, cardioMinutes)
            const planned = Boolean(info.planLabel) || info.plannedCardio != null
            const planText = [info.planLabel, info.plannedCardio != null ? plannedCardioText(info.plannedCardio) : null]
              .filter(Boolean)
              .join(" and ")
            const isSelected = day === activeDate
            const isToday = day === today
            return (
              <Pop key={day} index={index} {...CALENDAR_DAYS} style={styles.weekSlot}>
              <Press
                onPress={() => setActiveDate(day)}
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={
                  format(date, "EEEE, MMMM d") +
                  ", " +
                  tone.label +
                  (info.grade ? ", grade " + info.grade : "") +
                  (planText ? ", planned " + planText : "") +
                  (info.tapToPlan ? ", tap to plan" : "")
                }
                style={styles.weekDay}
              >
                <T
                  size={px(10)}
                  w={isToday ? "semibold" : "regular"}
                  c={isToday ? colors.primary : colors.mutedForeground}
                  style={styles.weekLetter}
                >
                  {format(date, "EEEEE")}
                </T>
                <View style={styles.weekCell}>
                  <View style={styles.weekFace}>
                    <TrainingFill tone={tone} />
                    <T size={rem(0.875)} w={tone.bold ? "bold" : "regular"} c={tone.color ?? colors.foreground} tabular>
                      {date.getDate()}
                    </T>
                    {planned && <View style={styles.plannedMark} />}
                  </View>
                  {/* The selected ring sits outside the face's clip so its glow shows, and eases in like the web's border colour. */}
                  <FadeLayer on={isSelected} duration={300} easing={twEase} style={styles.selected} />
                  {info.grade && (
                    <View style={styles.weekGrade} pointerEvents="none">
                      <GradeLetterBadge grade={info.grade} size={sp(4)} radius={px(5)} letter={px(9)} />
                    </View>
                  )}
                </View>
              </Press>
              </Pop>
            )
          })}
        </FeedLeaveRow>
      </Collapse>

      {/* The month, in the same place. */}
      <Collapse open={monthOpen} lazy duration={520} style={styles.clip}>
        <View style={styles.month}>
          <MonthNav first={first} onChangeMonth={changeMonth} canGoNext={canShiftMonthForward(activeDate, today)} leaveByRow />
          <MonthGrid first={first} activeDate={activeDate} today={today} onSelect={setActiveDate} dayInfo={dayInfo} leaveByRow />
        </View>
      </Collapse>

      {/* A future day is selected: plan it here. */}
      <Collapse open={planning} duration={520}>
        {planDate != null && (
          <View style={styles.plan}>
            <Rule />
            <T v="sm" w="semibold" style={styles.planHeading} accessibilityRole="header">
              Plan {format(parseDayKey(planDate), "EEEE, MMM d")}
            </T>
            <PlanDay
              key={model.userId + planDate}
              date={planDate}
              userId={model.userId}
              trainingSplit={model.user.trainingSplit}
              timeZone={model.timeZone}
            />
          </View>
        )}
      </Collapse>
    </View>
  )
}

/**
 * The day being planned, held for the length of the collapse after planning
 * ends so the panel folds away with its content instead of emptying first.
 */
function useHeldPlanDate(planning: boolean, activeDate: string): string | null {
  const [held, setHeld] = useState<string | null>(planning ? activeDate : null)
  useEffect(() => {
    if (planning) {
      setHeld(activeDate)
      return
    }
    const timer = setTimeout(() => setHeld(null), 600)
    return () => clearTimeout(timer)
  }, [planning, activeDate])
  return planning ? activeDate : held
}

const styles = StyleSheet.create({
  // The crew title sits as close to the calendar as the calendar does to the
  // grade card: the hero takes back the rest of the feed's gap.
  section: { marginBottom: rem(0.5) - FEED_GAP },
  hero: {
    overflow: "hidden",
    borderRadius: round["3xl"],
    borderWidth: 1,
    borderColor: white(0.09),
    backgroundColor: white(0.03),
    padding: sp(4),
    boxShadow: `inset 0 1px 0 ${white(0.08)}`,
  },
  heroRow: { flexDirection: "row", alignItems: "center", gap: sp(4) },
  heroText: { flex: 1, minWidth: 0 },
  eyebrowRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  eyebrow: { flexShrink: 1 },
  planTitle: { marginTop: sp(1), lineHeight: rem(1.125) * 1.25 },
  planNote: { marginTop: sp(1), lineHeight: rem(0.75) * 1.375 },
  xpRow: { flexDirection: "row", alignItems: "baseline", gap: sp(1.5), marginTop: sp(1) },
  xp: { lineHeight: rem(1.75), letterSpacing: rem(1.75) * -0.025 },
  gradeLine: { marginTop: sp(1.5), lineHeight: px(13) * 1.375 },
  rankChip: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    marginTop: sp(2),
    borderRadius: round.full,
    borderWidth: 1,
    borderColor: "transparent",
    paddingLeft: sp(2),
    paddingRight: sp(1.5),
  },
  rankChipFace: { top: -1, left: -1, right: -1, bottom: -1, borderRadius: round.full, borderWidth: 1 },
  rankText: { flexShrink: 1 },
  block: { marginTop: sp(3) },
  cue: { paddingTop: sp(3), lineHeight: rem(0.75) * 1.375 },
  own: { paddingTop: sp(3) },
  unavailable: { lineHeight: rem(0.75) * 1.375 },
  skeleton: { height: sp(24), borderRadius: round.xl, backgroundColor: "rgba(46, 50, 57, 0.45)" },
  next: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    marginTop: sp(3),
    borderRadius: round.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.15),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  nextText: { flex: 1, minWidth: 0 },
  nextEyebrow: { flexDirection: "row", alignItems: "center", gap: sp(1), marginBottom: sp(0.5) },
  nextCaps: { letterSpacing: px(10) * 0.025, lineHeight: px(10) * 1.375 },
  nextLabel: { lineHeight: rem(0.75) * 1.375 },
  calendar: {
    borderRadius: round["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    padding: sp(3),
  },
  calendarHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    marginBottom: sp(2),
  },
  calendarTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  calendarTitleText: { flexShrink: 1 },
  calendarToggle: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(2.5),
  },
  clip: { marginHorizontal: -sp(2) },
  week: { flexDirection: "row", gap: sp(1), paddingTop: sp(1.5), paddingBottom: sp(0.5), paddingHorizontal: sp(2) },
  weekSlot: { flex: 1, minWidth: 0 },
  weekDay: { alignItems: "center", gap: sp(1), paddingTop: sp(0.5), paddingBottom: sp(1) },
  weekLetter: { lineHeight: px(15) },
  weekCell: { width: "100%", maxWidth: sp(11), aspectRatio: 1 },
  weekFace: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: "transparent",
  },
  selected: {
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: colors.primary,
    boxShadow: `0 0 0 1px ${alpha(colors.primary, 0.6)}`,
  },
  plannedMark: {
    position: "absolute",
    bottom: 3,
    alignSelf: "center",
    width: sp(3),
    height: 3,
    borderRadius: round.full,
    backgroundColor: colors.primary,
  },
  weekGrade: {
    position: "absolute",
    right: -sp(1),
    top: -sp(1),
    borderRadius: px(5),
    backgroundColor: colors.background,
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.55)",
  },
  month: { paddingHorizontal: sp(1.5) + sp(2), paddingTop: sp(1) },
  plan: { marginTop: sp(3) },
  planHeading: { paddingTop: sp(3), marginBottom: sp(2) },
})
