/**
 * The month calendar the grade hero and a crew member's card both grow in
 * place: the month selector, the grid of day cells (training colour, corner
 * grade, planned label) with its legend, and a member's read-only month.
 * Port of CommunityMonthNav, CommunityMonthGrid, HubMemberMonth and
 * MemberMonthSummary in CommunityPanel.tsx.
 */
import { eachDayOfInterval, endOfMonth, format, startOfMonth } from "date-fns"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native"
import type { ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"

import {
  gradeFromPoints,
  trainingTotals,
  type CommunityMember,
  type CommunityMemberMonth,
  type CommunityMonth,
} from "@/lib/community"
import { plannedCardioText } from "@/lib/cardio-plan"
import type { DailyGrade } from "@/lib/grid-progress"
import { isOnVacation } from "@/lib/vacation-mode"

import { LIME_INK } from "~/features/hub/glass"
import { useApi } from "~/data/query"
import { GradeCountBadge, GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import type { MonthGridDay } from "~/features/hub/areas/grade/model"
import { CARDIO, round, STEPS_GOAL, trainingDayStyle, tw, VACATION_TONE } from "~/features/hub/areas/grade/palette"
import {
  Arrive,
  FadeLayer,
  Rule,
  SlideLine,
  TrainingFill,
  twEase,
  VacationMark,
  ValueChange,
} from "~/features/hub/areas/grade/parts"
import { FeedLeaveRow } from "~/features/hub/feed/Feed"
import { Fade, Pop } from "~/features/hub/feed/marks"
import { dayKeyOf, parseDayKey, useActiveDate, usePickedDate } from "~/state/ActiveDate"
import { alpha, colors, px, rem, sp } from "~/theme"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { communityQuery, useShownCommunity } from "~/features/communities/swap"
import { T } from "~/features/hub/areas/grade/Text"
import { kellySlab } from "~/ui/Text"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
/** One swatch each: days that hit more than one show their colours split, which reads on its own. */
const LEGEND = [
  { label: "Lift", workouts: 1, cardioMinutes: 0, steps: 0 },
  { label: "Cardio", workouts: 0, cardioMinutes: 1, steps: 0 },
  { label: "10k steps", workouts: 0, cardioMinutes: 0, steps: STEPS_GOAL },
]
const GRADE_ORDER: DailyGrade[] = ["S", "A", "B", "C", "F"]
const GAP = sp(1)
/** Seven columns: each takes a seventh of the row less its share of the six gaps. */
const COLUMN = { width: `${100 / 7}%` as const, paddingHorizontal: GAP / 2 }
const MONTH_DAYS = { step: 0.07, span: 0.42 }
/** The month's other rows (selector, weekday names, legend) play out like the calendar's header lines. */
const MONTH_LINES = { index: 0, step: 0.08, span: 0.64 }

/** A row of the month: in the grade calendar it plays out on its own as it reaches the top of the feed. */
function Row({ leave, style, children }: { leave: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return leave ? <FeedLeaveRow style={style}>{children}</FeedLeaveRow> : <View style={style}>{children}</View>
}

/** The month selector: previous month, "December 2026", next month. */
export function MonthNav({
  first,
  onChangeMonth,
  canGoNext,
  canGoBack = true,
  leaveByRow = false,
}: {
  first: Date
  onChangeMonth: (n: number) => void
  canGoNext: boolean
  /** False while planning: no going back before this month. */
  canGoBack?: boolean
  /** In the grade calendar: plays out as it reaches the top of the feed (the arrows slide off, the month fades). */
  leaveByRow?: boolean
}) {
  return (
    <Row leave={leaveByRow} style={styles.navRow}>
      <View style={styles.nav} accessibilityLabel="Month">
        <SlideLine {...MONTH_LINES}>
          <Press
            onPress={() => onChangeMonth(-1)}
            disabled={!canGoBack}
            accessibilityLabel="Previous month"
            style={styles.navButton}
          >
            <ChevronLeft size={sp(4)} color={colors.foreground} strokeWidth={2} />
          </Press>
        </SlideLine>
        <Fade {...MONTH_LINES}>
          {/* Settles in with the grid below as the month changes. */}
          <ValueChange value={format(first, "yyyy-MM")}>
            <T size={rem(1.125)} tabular accessibilityLiveRegion="polite" style={styles.navTitle}>
              {format(first, "MMMM yyyy")}
            </T>
          </ValueChange>
        </Fade>
        <SlideLine {...MONTH_LINES} from="right">
          <Press
            onPress={() => onChangeMonth(1)}
            disabled={!canGoNext}
            accessibilityLabel="Next month"
            style={styles.navButton}
          >
            <ChevronRight size={sp(4)} color={colors.foreground} strokeWidth={2} />
          </Press>
        </SlideLine>
      </View>
    </Row>
  )
}

/** Month grid of day cells, plus the colour legend. */
export function MonthGrid({
  first,
  activeDate,
  today,
  onSelect,
  dayInfo,
  leaveByRow = false,
}: {
  first: Date
  activeDate: string
  today: string
  onSelect: (day: string) => void
  dayInfo: (day: string) => MonthGridDay
  /** In the grade calendar: each week (and the weekday names, and the legend) plays out as it reaches the top of the feed. */
  leaveByRow?: boolean
}) {
  const dates = eachDayOfInterval({ start: first, end: endOfMonth(first) })
  const blanks = (first.getDay() + 6) % 7
  // Laid out a week to a row, so each week can play out on its own.
  const slots: (Date | null)[] = [...Array.from({ length: blanks }, () => null), ...dates]
  while (slots.length % 7) slots.push(null)
  // The legend names vacation only in a month that has some.
  const anyVacation = dates.some((date) => dayInfo(dayKeyOf(date)).vacation)
  const weeks: (Date | null)[][] = []
  for (let i = 0; i < slots.length; i += 7) weeks.push(slots.slice(i, i + 7))
  return (
    <>
      {/* Another month cross-fades in over the last instead of the cells flipping in place. */}
      <Swap swapKey={format(first, "yyyy-MM")}>
        <View style={styles.grid}>
          <Row leave={leaveByRow} style={styles.gridRow}>
            {WEEKDAYS.map((day, index) => (
              <Fade key={day} index={index} {...MONTH_DAYS} style={COLUMN}>
                <T size={px(10)} c={colors.mutedForeground} style={styles.weekday}>
                  {day.toUpperCase()}
                </T>
              </Fade>
            ))}
          </Row>
          {weeks.map((week, row) => (
            <Row key={row} leave={leaveByRow} style={styles.gridRow}>
              {week.map((date, column) => {
                if (!date) return <View key={"blank" + column} style={COLUMN} />
                const day = dayKeyOf(date)
                const info = dayInfo(day)
                const { entry, planLabel, plannedCardio, tapToPlan, vacation } = info
                // A vacation day is pink with a palm tree, never graded.
                const grade = vacation ? undefined : info.grade
                const { workouts, cardioMinutes } = trainingTotals([entry])
                const tone = vacation ? VACATION_TONE : trainingDayStyle(workouts, cardioMinutes, entry?.steps)
                const planText = [planLabel, plannedCardio != null ? plannedCardioText(plannedCardio) : null]
                  .filter(Boolean)
                  .join(" and ")
                const selected = day === activeDate
                const isToday = day === today
                // In the feed the days pop away column by column as their week scrolls off (the week's motion).
                return (
                  <Pop key={day} index={column} {...MONTH_DAYS} style={[COLUMN, styles.cellSlot]}>
                    <Press
                      onPress={() => onSelect(day)}
                      accessibilityState={{ selected }}
                      accessibilityLabel={
                        format(date, "MMMM d, yyyy") +
                        ", " +
                        tone.label +
                        (grade ? ", grade " + grade : "") +
                        (planText ? ", planned " + planText : "") +
                        (tapToPlan ? ", tap to plan" : "")
                      }
                      style={styles.cell}
                    >
                      <View style={styles.cellFace}>
                        <TrainingFill tone={tone} />
                        <T
                          size={rem(0.875)}
                          w={tone.bold || isToday ? "bold" : "regular"}
                          c={tone.color ?? colors.foreground}
                          tabular
                          style={isToday ? styles.todayNumber : null}
                        >
                          {date.getDate()}
                        </T>
                        {(planLabel || plannedCardio != null) && (
                          <T size={px(7)} w="bold" c={colors.primary} numberOfLines={1} style={styles.plan}>
                            {planLabel?.toUpperCase()}
                            {plannedCardio != null && (
                              // Blue = cardio, as in the legend. "+C" next to a planned
                              // lift, the full word when cardio is the only plan.
                              <T size={px(7)} w="bold" c={CARDIO.fill}>
                                {planLabel ? "+C" : "CARDIO"}
                              </T>
                            )}
                          </T>
                        )}
                      </View>
                      {/* The selected ring, outside the face's clip; its border eases over 500ms as on the web. */}
                      <FadeLayer on={selected} duration={500} easing={twEase} style={styles.cellSelected} />
                      {grade && (
                        <View style={styles.cornerGrade} pointerEvents="none">
                          <GradeLetterBadge grade={grade} size={sp(3.5)} radius={px(4)} letter={px(8)} />
                        </View>
                      )}
                      {vacation && (
                        <View style={styles.cornerGrade} pointerEvents="none">
                          <VacationMark />
                        </View>
                      )}
                    </Press>
                  </Pop>
                )
              })}
            </Row>
          ))}
        </View>
      </Swap>
      <Row leave={leaveByRow}>
        <SlideLine {...MONTH_LINES} style={styles.legend}>
          {LEGEND.map((item) => (
            <View key={item.label} style={styles.legendItem}>
              <View style={styles.swatch}>
                <TrainingFill tone={trainingDayStyle(item.workouts, item.cardioMinutes, item.steps)} />
              </View>
              <T size={px(11)} c={colors.mutedForeground}>
                {item.label}
              </T>
            </View>
          ))}
          {anyVacation && (
            <View style={styles.legendItem}>
              <View style={styles.swatch}>
                <TrainingFill tone={VACATION_TONE} />
              </View>
              <T size={px(11)} c={colors.mutedForeground}>
                Vacation
              </T>
            </View>
          )}
        </SlideLine>
      </Row>
    </>
  )
}

function formatGradeAverage(points: number | null) {
  return points == null
    ? "—"
    : `${gradeFromPoints(points)} · ${points.toLocaleString("en-US", { maximumFractionDigits: 1 })}`
}

/** A member's month at a glance: average day grade and the S/A/B/C/F counts. */
function MemberMonthSummary({ summary, first }: { summary: CommunityMemberMonth["summary"]; first: Date }) {
  return (
    // animate-scale-in stagger-1
    <Arrive kind="scaleIn" delay={45} style={styles.summary}>
      <T v="xs" c={colors.mutedForeground}>
        {format(first, "MMMM")} avg day grade{" "}
        <T v="xs" w="medium" c={tw.violet200} tabular>
          {formatGradeAverage(summary.averagePoints)}
        </T>
        {" · "}
        {summary.gradedDays} graded {summary.gradedDays === 1 ? "day" : "days"}
      </T>
      <View style={styles.counts} accessibilityLabel={`Grades in ${format(first, "MMMM yyyy")}`}>
        {GRADE_ORDER.map((letter) => (
          <GradeCountBadge
            key={letter}
            grade={letter}
            count={summary.counts[letter]}
            period="this month"
            dim={summary.counts[letter] === 0}
          />
        ))}
      </View>
    </Arrive>
  )
}

/**
 * A crew member's month inside their hub card (tap their name): the same
 * calendar, read-only, under the month's grade spread. Tapping a day moves the
 * hub to it, as the grade calendar does, so their card above shows that day.
 */
export function MemberMonth({
  member,
  community,
  communityId,
  today,
}: {
  member: CommunityMember
  /** The hub's Community month, shown until the member's own month loads. */
  community: CommunityMonth | null
  /** Whose crew this card is in (each community's crew is its own); the shown community when left out. */
  communityId?: string | null
  today: string
}) {
  const { activeDate, setActiveDate } = useActiveDate()
  // The picked day is ringed on the tap; the month and its marks follow the hub.
  const picked = usePickedDate()
  const first = startOfMonth(parseDayKey(activeDate))
  const month = format(first, "yyyy-MM")
  const shown = useShownCommunity()
  const crewId = communityId === undefined ? shown.id : communityId
  const query = useApi<CommunityMemberMonth>(
    communityId !== undefined || shown.ready
      ? `/api/community/member-month?userId=${encodeURIComponent(member.id)}&month=${month}${communityQuery(crewId)}`
      : null,
  )
  // Another month's payload is never shown as this one's.
  const data = query.data && query.data.month === month && query.data.member.id === member.id ? query.data : null
  const dayInfo = (day: string): MonthGridDay => {
    if (data) {
      const plan = data.plans[day]
      return {
        entry: data.days[day],
        grade: data.grades[day],
        planLabel: plan?.label,
        plannedCardio: plan?.cardioMinutes ?? undefined,
        vacation: isOnVacation(data.member.vacations, day),
      }
    }
    return {
      entry: community?.days[day]?.[member.id],
      grade: community?.standings?.daily[day]?.[member.id]?.grade,
      vacation: isOnVacation(member.vacations, day),
    }
  }
  return (
    <View style={styles.memberMonth}>
      <Rule />
      <View style={styles.memberMonthTitle}>
        <CalendarDays size={sp(3.5)} color={alpha(tw.teal200, 0.8)} strokeWidth={2} />
        <T size={px(10)} w="semibold" c={colors.mutedForeground} style={styles.caps} accessibilityRole="header">
          {`${member.name}’s ${format(first, "MMMM")}`.toUpperCase()}
        </T>
      </View>
      {data ? (
        <MemberMonthSummary summary={data.summary} first={first} />
      ) : (
        <T v="xs" c={colors.mutedForeground} style={styles.status} accessibilityLiveRegion="polite">
          {query.error ? "Their month is unavailable right now." : "Loading their month…"}
        </T>
      )}
      <View style={styles.memberGrid}>
        {/* In a crew card each week recedes as it reaches the top, like the grade calendar's. */}
        <MonthGrid first={first} activeDate={picked} today={today} onSelect={setActiveDate} dayInfo={dayInfo} leaveByRow />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  navRow: { marginBottom: sp(4) },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(0.5) },
  navButton: { width: sp(11), height: sp(11), borderRadius: round.lg, alignItems: "center", justifyContent: "center" },
  navTitle: { minWidth: rem(8.5), textAlign: "center", fontFamily: kellySlab, letterSpacing: 0, lineHeight: rem(1.75) },
  grid: { rowGap: GAP },
  gridRow: { flexDirection: "row", marginHorizontal: -GAP / 2 },
  weekday: { textAlign: "center", paddingBottom: sp(1), lineHeight: px(15) },
  cellSlot: { minHeight: sp(11) },
  cell: { flex: 1, minHeight: sp(11) },
  cellFace: {
    flex: 1,
    minHeight: sp(11),
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: "transparent",
  },
  cellSelected: {
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: LIME_INK,
    boxShadow: `0 0 0 1px ${alpha(LIME_INK, 0.6)}`,
  },
  todayNumber: {
    textDecorationLine: "underline",
    textDecorationColor: alpha(colors.primary, 0.65),
  },
  plan: {
    position: "absolute",
    left: sp(0.5),
    right: sp(0.5),
    bottom: sp(0.5),
    textAlign: "center",
    lineHeight: px(7),
    letterSpacing: px(7) * 0.04,
  },
  cornerGrade: {
    position: "absolute",
    right: -sp(1.75),
    top: -sp(1.75),
    zIndex: 20,
    borderRadius: px(4),
    backgroundColor: colors.background,
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.55)",
  },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: sp(3), rowGap: sp(1), marginTop: sp(4) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  swatch: { width: sp(3), height: sp(3), borderRadius: round.sm, overflow: "hidden" },
  summary: { marginTop: sp(3) },
  counts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(1.5), marginTop: sp(1.5) },
  memberMonth: { marginTop: sp(3) },
  memberMonthTitle: { flexDirection: "row", alignItems: "center", gap: sp(1.5), paddingTop: sp(3) },
  caps: { letterSpacing: px(10) * 0.025 },
  status: { marginTop: sp(2) },
  memberGrid: { marginTop: sp(3) },
})
