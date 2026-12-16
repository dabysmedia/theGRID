/**
 * Daily grade: the first thing on the hub. The day's grade with what lifts it
 * and your own day, the crew leaderboard grown from the rank chip, and the
 * grade calendar (week or month), which also plans future days. Port of
 * `HubGradeHero` in HubGradeHero.tsx and its FeedSection in WeeklyHero.tsx.
 */
import { addMonths, differenceInCalendarDays, format, startOfMonth } from "date-fns"
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  Dumbbell,
  Flame,
  Footprints,
  Palmtree,
  Sparkles,
  Trophy,
} from "lucide-react-native"
import { useEffect, useState } from "react"
import { Platform, StyleSheet, View } from "react-native"
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  FadeOutRight,
  LayoutAnimationConfig,
  useAnimatedStyle,
} from "react-native-reanimated"

import { plannedCardioText } from "@/lib/cardio-plan"
import { trainingTotals } from "@/lib/community"
import {
  gradeSuggestionFamily,
  gradeSuggestionLabel,
  type GradeSuggestion,
  type SuggestionFamily,
} from "@/lib/grade-suggestion"
import type { DailyGrade } from "@/lib/grid-progress"
import { addDaysToYmd } from "@/lib/steps-day"
import { canShiftMonthForward, shiftViewedMonth } from "@/lib/viewed-date"

import { glassControl, LIME_INK, panel } from "~/features/hub/glass"
import { GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import { EMBLEM_SIZE, GradeEmblem } from "~/features/hub/areas/grade/GradeEmblem"
import { GradeRulesInfo } from "~/features/hub/areas/grade/GradeRules"
import { useCommunitySwapStyle } from "~/features/communities/swap"
import { Leaderboard } from "~/features/hub/areas/grade/Leaderboard"
import { MemberCard, SyncNowButton } from "~/features/hub/areas/grade/MemberCard"
import { useGradeModel, type GradeModel, type MonthGridDay } from "~/features/hub/areas/grade/model"
import { MonthGrid, MonthNav } from "~/features/hub/areas/grade/MonthGrid"
import { round, trainingDayStyle, VACATION, VACATION_TONE } from "~/features/hub/areas/grade/palette"
import {
  ColorLayer,
  cssEase,
  FadeLayer,
  Rule,
  SlideLine,
  TrainingFill,
  twEase,
  useToggleTurn,
  VacationMark,
  ValueChange,
} from "~/features/hub/areas/grade/parts"
import { useNearbyDays } from "~/data/nearbyDays"
import { PlanDay } from "~/features/hub/areas/grade/PlanDay"
import { planWeek, planWeekFrom, planWeekScrolls, usePlanAhead, usePlanWeekRequests } from "~/features/plan/planWeek"
import { FeedCardLight, FeedLeaveRow, FeedSection, useFeedScroll } from "~/features/hub/feed/Feed"
import { LiveWorkoutSlot } from "~/features/hub/LiveWorkoutHero"
import { Pop } from "~/features/hub/feed/marks"
import { dayKeyOf, parseDayKey, usePickedDate } from "~/state/ActiveDate"
import { alpha, colors, fg, px, rem, sp, tint, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { ease, easeOut } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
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
  // The calendar is where days are picked: the days either side are fetched ahead.
  useNearbyDays()
  // Your own month is the grade calendar's: your name in the hero opens it too.
  const [monthOpen, setMonthOpen] = useState(false)
  // Plan ahead: the week shows the days ahead and a tapped day (today on) opens its planner.
  const planAhead = usePlanAhead()
  return (
    // The calendar is the area's detail. Its card stays put as it scrolls away,
    // and each row on it recedes as that row reaches the top of the feed, the
    // way the crew's cards below it do: what goes is always what is leaving.
    <FeedSection
      label="Daily grade"
      style={styles.section}
      fold={false}
      leaveUnder
      detail={<GradeCalendar model={model} planAhead={planAhead} monthOpen={monthOpen} onToggleMonth={() => setMonthOpen((open) => !open)} />}
    >
      {/* While a workout is live, it takes the grade's place at the top of the hub. */}
      <LiveWorkoutSlot>
        <GradeHero model={model} monthOpen={monthOpen} onToggleMonth={() => setMonthOpen((open) => !open)} />
      </LiveWorkoutSlot>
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
  // The leaderboard fades and slides as one community gives way to another.
  const swapStyle = useCommunitySwapStyle()
  const hasBoard = community?.standings != null && members.length > 1
  const turn = useToggleTurn(boardOpen)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  const chipText = tint(color, 55)
  // A day ahead, just looked at: what is planned for it, nothing to change here.
  const ahead = planning

  return (
    <View style={styles.hero}>
      {/* .hub-grade-hero: the grade's colour glows in from the top left corner and,
          fainter, the bottom right; the card's own light, brightest as it is read. */}
      <FeedCardLight radius={round["3xl"]} color={color} glow={0.14} under={0.045} reach={[1.12, 0.94]} />
      <View style={styles.heroRow}>
        {model.onVacation && !planning ? (
          <VacationEmblem />
        ) : (
          <GradeEmblem grade={grade} fraction={planning ? 0 : model.xp / Math.max(model.maxXp, 1)} color={color} />
        )}
        <View style={styles.heroText}>
          <View style={styles.eyebrowRow}>
            <T v="hudMicro" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.eyebrow}>
              {ahead
                ? `Ahead · ${format(selected, "EEE, MMM d")}`
                : model.onVacation
                  ? viewingToday
                    ? "On vacation"
                    : `On vacation · ${format(selected, "EEE, MMM d")}`
                  : viewingToday
                    ? "Today’s grade"
                    : format(selected, "EEE, MMM d")}
            </T>
            <View style={styles.heroTools}>
              {/* Sync your wearable now, beside the (i): turns while any sync runs. */}
              {viewingToday && !planning && me?.wearable ? (
                <SyncNowButton provider={me.wearable.provider} style={styles.heroTool} />
              ) : null}
              {!planning && !model.onVacation && <GradeRulesInfo />}
            </View>
          </View>
          {ahead ? (
            <PlannedDay info={model.dayInfo(model.activeDate)} />
          ) : model.onVacation ? (
            <TimeOff until={model.vacationUntil} viewingToday={viewingToday} />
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
                  <T size={XP_SIZE} w="semibold" c="#f6f8fa" tabular style={styles.xp}>
                    {model.snapshotReady ? Math.round(model.xp) : "—"}
                  </T>
                </ValueChange>
                <T size={14} w="medium" c="#afb9c4" numberOfLines={1} adjustsFontSizeToFit style={styles.xpUnit}>
                  / {model.maxXp} XP
                </T>
              </View>
              <T size={13} w="medium" c="#e4e9ec" style={styles.gradeLine}>
                {grade ? GRADE_LINE[grade] : "Log something to earn a grade."}
              </T>
              {hasBoard && (
                <Press
                  onPress={() => setBoardOpen((open) => !open)}
                  accessibilityLabel={boardOpen ? "Hide the leaderboard" : "Show the leaderboard"}
                  accessibilityState={{ expanded: boardOpen }}
                  hitSlop={{ top: 6, bottom: 6 }}
                  style={[styles.rankChip, glassControl(color)]}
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
          <Animated.View style={swapStyle}>
            <Leaderboard standings={community.standings} members={members} userId={model.userId} />
          </Animated.View>
        </Collapse>
      )}

      {next && !model.onVacation && <NextGradeRow suggestion={next} />}
      {!next && !planning && !model.onVacation && cue && (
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
                ownSync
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

/** The hero's emblem on a vacation day: a palm tree on pink instead of a grade ring. */
function VacationEmblem() {
  return (
    <View style={styles.vacationEmblem} accessible accessibilityLabel="On vacation">
      <Palmtree size={rem(2.6)} color={VACATION.soft} strokeWidth={1.75} />
    </View>
  )
}

/**
 * A vacation day in the hero: no grade or XP, just "enjoy it". Everything logged still
 * shows below, as on any other day.
 */
function TimeOff({ until, viewingToday }: { until: string | null; viewingToday: boolean }) {
  const back = until ? format(parseDayKey(until), "EEE, MMM d") : null
  return (
    <>
      <T v="lg" w="semibold" c={VACATION.soft} style={styles.planTitle}>
        {viewingToday ? "Enjoy your time off" : "Time off"}
      </T>
      <T v="xs" c={colors.mutedForeground} style={styles.planNote}>
        {viewingToday
          ? "No grade while you’re away. Everything you log still shows here."
          : "A vacation day: no grade. What you logged still shows."}
        {back && viewingToday ? ` Back on ${back}.` : ""}
      </T>
    </>
  )
}

/**
 * A day ahead, looked at outside plan-ahead mode: what's planned for it, outlined, or
 * "Unplanned day". Read only; changing it is Plan ahead's job.
 */
function PlannedDay({ info }: { info: MonthGridDay }) {
  const items = [
    info.planLabel ? { key: "lift", Icon: Dumbbell, text: info.planLabel } : null,
    info.plannedCardio != null ? { key: "cardio", Icon: Activity, text: plannedCardioText(info.plannedCardio) } : null,
  ].filter((item) => item != null)
  if (items.length === 0) {
    return (
      <T v="lg" w="semibold" c={colors.mutedForeground} style={styles.planTitle}>
        Unplanned day
      </T>
    )
  }
  return (
    <>
      <T v="lg" w="semibold" style={styles.planTitle}>
        Planned
      </T>
      <View style={styles.plannedList}>
        {items.map(({ key, Icon, text }) => (
          <View key={key} style={styles.plannedItem}>
            <Icon size={sp(3.5)} color={fg(0.8)} strokeWidth={2} />
            <T size={px(12)} w="medium" c={fg(0.9)} numberOfLines={1} style={styles.plannedText}>
              {text}
            </T>
          </View>
        ))}
      </View>
    </>
  )
}

const SUGGESTION_ICON: Record<SuggestionFamily, typeof Dumbbell> = {
  workout: Dumbbell,
  cardio: Activity,
  steps: Footprints,
  food: Flame,
}

/**
 * What gets you the next grade, weighed against your week (see suggestGradeBoost): the
 * pick and a second option of another kind, each on its own row with the grade it reaches,
 * the one that gets you furthest first (the why stays out: it was clutter). No Start here:
 * starting lives in the Training area, and the grade only says what would move it.
 */
function NextGradeRow({ suggestion }: { suggestion: GradeSuggestion }) {
  const options = orderByReach([suggestion, suggestion.alternative ?? null])
  return (
    <View style={styles.next}>
      <View style={styles.nextEyebrow}>
        <Sparkles size={sp(2.5)} color={colors.mutedForeground} strokeWidth={2} />
        <T size={px(10)} w="semibold" c={colors.mutedForeground} style={styles.nextCaps}>
          NEXT GRADE
        </T>
      </View>
      {options.map((option, index) => (
        <NextGradeOption key={index} option={option} divided={index > 0} />
      ))}
    </View>
  )
}

const REACH: Record<DailyGrade, number> = { F: 0, C: 1, B: 2, A: 3, S: 4 }

/** Highest grade first; at the same grade, the bigger effort (a lift before ten minutes of cardio) gets you further. */
function orderByReach(options: (GradeSuggestion | null)[]): GradeSuggestion[] {
  return options
    .filter((option): option is GradeSuggestion => option != null)
    .sort((a, b) => REACH[b.grade] - REACH[a.grade] || b.effortMinutes - a.effortMinutes)
}

function NextGradeOption({ option, divided }: { option: GradeSuggestion; divided: boolean }) {
  const label = gradeSuggestionLabel(option)
  const Icon = SUGGESTION_ICON[gradeSuggestionFamily(option)]
  return (
    <View
      style={[styles.nextMain, divided && styles.nextDivided]}
      accessible
      accessibilityLabel={`${divided ? "Or " : "Next grade: "}${label} gets you grade ${option.grade}`}
    >
      <Icon size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      <T v="xs" c={fg(0.85)} style={[styles.nextText, styles.nextLabel]}>
        {label}
      </T>
      <ArrowRight size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
      <GradeLetterBadge grade={option.grade} size={sp(7)} radius={round.lg} letter={rem(1)} />
    </View>
  )
}

/* ── Calendar ───────────────────────────────────────────────────────────── */

function GradeCalendar({
  model,
  planAhead,
  monthOpen,
  onToggleMonth,
}: {
  model: GradeModel
  /** Plan-ahead mode: the week shows the days ahead, and Plan ahead reads Save. */
  planAhead: boolean
  monthOpen: boolean
  onToggleMonth: () => void
}) {
  const { setActiveDate, today, dayInfo } = model
  // The selection, the week and the month follow the tap at once; the days'
  // marks and the plan follow with the rest of the hub (see ActiveDateProvider).
  const picked = usePickedDate()
  const tomorrow = addDaysToYmd(today, 1)

  // Planning keeps to the calendar: the hub stays on the day it shows (the hero, the date at the
  // top), and the day being planned is the calendar's own. Nothing is picked until it's tapped.
  const [planDay, setPlanDay] = useState<string | null>(null)
  /** The first of the seven days ahead shown: tomorrow, or the next week the bell asked about. */
  const [anchor, setAnchor] = useState(tomorrow)
  /** yyyy-MM-dd, the 1st: the month shown while planning. */
  const [planMonth, setPlanMonth] = useState(tomorrow.slice(0, 7) + "-01")

  const first = planAhead ? parseDayKey(planMonth) : startOfMonth(parseDayKey(picked))
  // Planning ahead, the month steps forward a few months; otherwise never past this one.
  const canGoNext = planAhead
    ? first < addMonths(startOfMonth(parseDayKey(today)), MONTHS_AHEAD)
    : canShiftMonthForward(picked, today)
  const canGoBack = !planAhead || planMonth.slice(0, 7) > today.slice(0, 7)
  const changeMonth = (n: number) => {
    if (n > 0 && !canGoNext) return
    if (n < 0 && !canGoBack) return
    if (!planAhead) return setActiveDate(shiftViewedMonth(picked, n, today))
    setPlanMonth(dayKeyOf(addMonths(first, n)))
  }
  const weekDays = planAhead ? weekAhead(planDay ?? anchor, anchor) : weekBehind(picked, today)
  const turn = useToggleTurn(monthOpen)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  const planning = planAhead && planDay != null
  const shownPlanDay = useHeldPlanDate(planning, planDay)

  // Plan ahead (here, the bell's "Plan it" or settings): up to the calendar, showing the seven
  // days asked about (from tomorrow, or the next week's first day). No day is picked for you.
  const requests = usePlanWeekRequests()
  const { scrollToTop } = useFeedScroll()
  const [answered, setAnswered] = useState(requests)
  useEffect(() => {
    if (requests === answered) return
    setAnswered(requests)
    const asked = planWeekFrom()
    const start = asked != null && asked > today ? asked : addDaysToYmd(today, 1)
    setAnchor(start)
    setPlanDay(null)
    setPlanMonth(start.slice(0, 7) + "-01")
    // The calendar's own button is already on screen: only the bell and settings scroll up.
    if (planWeekScrolls()) scrollToTop()
  }, [requests, answered, today, scrollToTop])

  /** A day from today on, while planning: its planner opens below (vacation days can't be planned). */
  const choosePlanDay = (day: string) => {
    if (day < today) return
    setPlanDay(day)
  }

  const togglePlan = () => {
    if (planAhead) {
      // Every pick saved as it was made: Save closes the planner and brings the last seven days back.
      haptic("success")
      planWeek.close()
      setPlanDay(null)
    } else {
      planWeek.open(undefined, { scroll: false })
    }
  }

  return (
    <View style={styles.calendar}>
      <FeedCardLight radius={round["2xl"]} />
      {/* As each row reaches the top it plays out, the way the crew's cards do: the title and
          the toggle slide off to their sides, the days pop away. */}
      <FeedLeaveRow style={styles.calendarHead}>
        <SlideLine {...CALENDAR_LINES} style={styles.calendarTitle}>
          <CalendarDays size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.calendarTitleText}>
            {monthOpen
              ? planAhead
                ? "Plan the month"
                : "Grade calendar"
              : planAhead
                ? "Plan ahead"
                : "Last 7 days"}
          </T>
        </SlideLine>
        <SlideLine {...CALENDAR_LINES} from="right" style={styles.calendarActions}>
          <Press
            onPress={togglePlan}
            accessibilityLabel={planAhead ? "Save the plan and go back to the last seven days" : "Plan ahead"}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.calendarToggle}
          >
            <ColorLayer
              bg={planAhead ? alpha(colors.primary, 0.16) : white(0.03)}
              border={planAhead ? alpha(colors.primary, 0.5) : white(0.1)}
              duration={240}
              easing={cssEase}
              style={styles.toggleFace}
            />
            <Swap swapKey={planAhead}>
              {planAhead ? (
                <View style={styles.planLabel}>
                  <Check size={sp(3.5)} color={colors.primary} strokeWidth={2.4} />
                  <T size={px(11)} w="semibold" c={colors.primary}>
                    Save
                  </T>
                </View>
              ) : (
                <View style={styles.planLabel}>
                  <CalendarRange size={sp(3.5)} color={fg(0.85)} strokeWidth={2} />
                  <T size={px(11)} w="medium" c={fg(0.85)}>
                    Plan ahead
                  </T>
                </View>
              )}
            </Swap>
          </Press>
          <Press
            onPress={onToggleMonth}
            accessibilityState={{ expanded: monthOpen }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.calendarToggle}
          >
            <ColorLayer bg={white(0.03)} border={white(0.1)} style={styles.toggleFace} />
            <T size={px(11)} w="medium" c={fg(0.85)}>
              {monthOpen ? "Week" : "Month"}
            </T>
            <Animated.View style={chevron}>
              <ChevronDown size={sp(3.5)} color={fg(0.85)} strokeWidth={2} />
            </Animated.View>
          </Press>
        </SlideLine>
      </FeedLeaveRow>

      {/* The last seven days, or (planning) the seven ahead: the days give way to each other,
          the old ones out one side as the new come in from the other. The corner grades hang
          over the cells: room for them inside the clip. */}
      <Collapse open={!monthOpen} duration={420} style={styles.clip}>
        <LayoutAnimationConfig skipEntering>
          <FeedLeaveRow style={styles.week} accessibilityLabel={planAhead ? "The days ahead" : "The last seven days"}>
            {weekDays.map((day, index) => {
              const date = parseDayKey(day)
              const info = dayInfo(day)
              const { workouts, cardioMinutes } = trainingTotals([info.entry])
              const tone = info.vacation ? VACATION_TONE : trainingDayStyle(workouts, cardioMinutes, info.entry?.steps)
              const planned = Boolean(info.planLabel) || info.plannedCardio != null
              const planText = [info.planLabel, info.plannedCardio != null ? plannedCardioText(info.plannedCardio) : null]
                .filter(Boolean)
                .join(" and ")
              const isSelected = planAhead ? day === planDay : day === picked
              const isToday = day === today
              const future = day > today
              return (
                <Animated.View
                  key={day}
                  entering={tileIn(future, index)}
                  exiting={tileOut(future, index)}
                  style={styles.weekSlot}
                >
                  <Pop index={index} {...CALENDAR_DAYS}>
                    <Press
                      onPress={() => (planAhead ? choosePlanDay(day) : setActiveDate(day))}
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={
                        format(date, "EEEE, MMMM d") +
                        ", " +
                        (info.vacation ? "vacation" : future ? (planned ? "planned " + planText : "unplanned") : tone.label) +
                        (info.grade ? ", grade " + info.grade : "") +
                        (!future && planText ? ", planned " + planText : "") +
                        (future && planAhead && !info.vacation ? ", tap to plan" : "")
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
                        <View
                          style={[styles.weekFace, future && planAhead && !planned && !info.vacation && styles.openFace]}
                        >
                          <TrainingFill tone={tone} />
                          <T
                            size={rem(0.875)}
                            w={tone.bold ? "bold" : "regular"}
                            c={tone.color ?? colors.foreground}
                            tabular
                          >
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
                        {info.vacation && (
                          <View style={styles.weekGrade} pointerEvents="none">
                            <VacationMark size={sp(4)} radius={px(5)} />
                          </View>
                        )}
                      </View>
                    </Press>
                  </Pop>
                </Animated.View>
              )
            })}
          </FeedLeaveRow>
        </LayoutAnimationConfig>
      </Collapse>

      {/* The month, in the same place. Planning ahead, any day from today on opens its planner. */}
      <Collapse open={monthOpen} lazy duration={520} style={styles.clip}>
        <View style={styles.month}>
          <MonthNav first={first} onChangeMonth={changeMonth} canGoNext={canGoNext} canGoBack={canGoBack} leaveByRow />
          <MonthGrid
            first={first}
            activeDate={planAhead ? (planDay ?? "") : picked}
            today={today}
            onSelect={planAhead ? choosePlanDay : setActiveDate}
            dayInfo={dayInfo}
            leaveByRow
          />
        </View>
      </Collapse>

      {/* Plan ahead, on a tapped day from today on: plan it here, each pick saved as it's made.
          It opens once and stays open from day to day; only what's in it changes. */}
      <Collapse open={planning} duration={520}>
        {shownPlanDay != null && (
          <View style={styles.plan}>
            <Rule />
            <T v="sm" w="semibold" style={styles.planHeading} accessibilityRole="header">
              Plan {format(parseDayKey(shownPlanDay), "EEEE, MMM d")}
            </T>
            <Swap swapKey={dayInfo(shownPlanDay).vacation ? "vacation" : "plan"}>
              {dayInfo(shownPlanDay).vacation ? (
                <View style={styles.planVacation}>
                  <VacationMark size={sp(5)} radius={px(6)} />
                  <T v="xs" c={colors.mutedForeground} style={styles.planVacationText}>
                    You’re on vacation this day. Time off stays unplanned.
                  </T>
                </View>
              ) : (
                <PlanDay
                  key={model.userId}
                  date={shownPlanDay}
                  userId={model.userId}
                  trainingSplit={model.user.trainingSplit}
                  timeZone={model.timeZone}
                />
              )}
            </Swap>
          </View>
        )}
      </Collapse>
    </View>
  )
}

/** How far ahead the month steps while planning. */
const MONTHS_AHEAD = 3

/** The seven days ending today (or, for a day picked further back, the seven that hold it). */
function weekBehind(picked: string, today: string): string[] {
  const back = Math.max(0, Math.floor(differenceInCalendarDays(parseDayKey(today), parseDayKey(picked)) / 7)) * 7
  const end = addDaysToYmd(today, -back)
  return Array.from({ length: 7 }, (_, index) => addDaysToYmd(end, index - 6))
}

/** Planning: the seven days from `anchor` (or, for a day further ahead, the seven that hold it). */
function weekAhead(day: string, anchor: string): string[] {
  const ahead = Math.max(0, Math.floor(differenceInCalendarDays(parseDayKey(day), parseDayKey(anchor)) / 7)) * 7
  const start = addDaysToYmd(anchor, ahead)
  return Array.from({ length: 7 }, (_, index) => addDaysToYmd(start, index))
}

/**
 * The days trading places: past days come and go on the left, days ahead on the right, so
 * Plan ahead slides the week forward and Save slides it back, each day a beat after the last.
 * (The browser build gets a plain fade: see the note on `enter` in ~/ui/motion.)
 */
const browser = Platform.OS === "web"
function tileIn(future: boolean, index: number) {
  const beat = future ? index : 6 - index
  if (browser) return FadeIn.duration(260)
  return (future ? FadeInRight : FadeInLeft)
    .duration(380)
    .delay(150 + beat * 40)
    .easing(easeOut)
}
function tileOut(future: boolean, index: number) {
  const beat = future ? 6 - index : index
  if (browser) return FadeOut.duration(150)
  return (future ? FadeOutRight : FadeOutLeft)
    .duration(240)
    .delay(beat * 25)
    .easing(ease)
}

/**
 * The day being planned, held for the length of the collapse after planning
 * ends so the panel folds away with its content instead of emptying first.
 */
function useHeldPlanDate(planning: boolean, day: string | null): string | null {
  const [held, setHeld] = useState<string | null>(planning ? day : null)
  useEffect(() => {
    if (planning) {
      setHeld(day)
      return
    }
    const timer = setTimeout(() => setHeld(null), 600)
    return () => clearTimeout(timer)
  }, [planning, day])
  return planning ? day : held
}

const XP_SIZE = Math.round(EMBLEM_SIZE * 0.365)

const styles = StyleSheet.create({
  // The crew title sits as close to the calendar as the calendar does to the
  // grade card: the hero takes back the rest of the feed's gap.
  section: { marginBottom: rem(0.5) - FEED_GAP },
  hero: {
    overflow: "hidden",
    borderRadius: round["3xl"],
    ...panel,
    padding: sp(4),
  },
  heroRow: { flexDirection: "row", alignItems: "center", gap: EMBLEM_SIZE < 92 ? 10 : sp(4) },
  heroText: { flex: 1, minWidth: 0 },
  eyebrowRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  eyebrow: { flexShrink: 1, fontSize: 10, lineHeight: 14, letterSpacing: EMBLEM_SIZE < 92 ? 0.6 : 1.1, color: "#c4ccc2" },
  heroTools: { flexDirection: "row", alignItems: "center" },
  heroTool: { width: EMBLEM_SIZE < 92 ? 32 : 44, height: 44, borderRadius: round.lg, alignItems: "center", justifyContent: "center" },
  planTitle: { marginTop: sp(1), lineHeight: rem(1.125) * 1.25 },
  vacationEmblem: {
    width: EMBLEM_SIZE,
    height: EMBLEM_SIZE,
    borderRadius: EMBLEM_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(VACATION.fill, 0.12),
    borderWidth: 2,
    borderColor: alpha(VACATION.fill, 0.45),
  },
  planNote: { marginTop: sp(1), lineHeight: rem(0.75) * 1.375 },
  xpRow: { flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
  xp: { lineHeight: XP_SIZE * 1.12, letterSpacing: -XP_SIZE * 0.052 },
  xpUnit: { flexShrink: 1 },
  gradeLine: { marginTop: sp(1.5), lineHeight: 18 },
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
    gap: sp(2),
    marginTop: sp(3),
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: "rgba(0, 0, 0, 0.20)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  nextMain: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  nextText: { flex: 1, minWidth: 0 },
  nextDivided: { paddingTop: sp(2), borderTopWidth: 1, borderTopColor: white(0.06) },
  nextEyebrow: { flexDirection: "row", alignItems: "center", gap: sp(1), marginBottom: -sp(0.5) },
  nextCaps: { letterSpacing: px(10) * 0.025, lineHeight: px(10) * 1.375 },
  nextLabel: { lineHeight: rem(0.75) * 1.375 },
  calendar: {
    borderRadius: round["2xl"],
    ...panel,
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
  calendarActions: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  calendarToggle: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    borderRadius: round.full,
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
    borderColor: LIME_INK,
    boxShadow: `0 0 0 1px ${alpha(LIME_INK, 0.6)}`,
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
  toggleFace: { ...glassControl("#a6b4c0"), borderRadius: round.full },
  planLabel: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
  openFace: { borderWidth: 1, borderStyle: "dashed", borderColor: white(0.16) },
  plannedList: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(2) },
  plannedItem: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: white(0.18),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1.5),
  },
  plannedText: { flexShrink: 1 },
  planVacation: { flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingBottom: sp(1) },
  planVacationText: { flex: 1, lineHeight: rem(0.75) * 1.4 },
})
