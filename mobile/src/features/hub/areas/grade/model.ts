/**
 * What the grade hero and the crew derive from the viewed day. Port of
 * `useGradeHeroModel` in HubGradeHero.tsx, with the data hooks it is fed by on
 * the web (`useCommunityMonth` in useHubFeedData.ts and `useGridProgress`).
 */
import { trainingTotals, type CommunityActivity, type CommunityMember, type CommunityMonth } from "@/lib/community"
import { suggestionForMemberCard, type GradeSuggestion } from "@/lib/grade-suggestion"
import type { DailyGrade, ProgressSnapshot } from "@/lib/grid-progress"
import { stepsDayKeysEndingAt } from "@/lib/steps-day"
import { isOnVacation, vacationSpanOn } from "@/lib/vacation-mode"
import { communityDayView, isFuturePlanDay, plannedDayLabel, todayPlanEditTarget } from "@/lib/workouts/plan-day"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"

import { useApi } from "~/data/query"
import { usePlanAhead } from "~/features/plan/planWeek"
import { communityMonthPath, useShownCommunity } from "~/features/communities/swap"
import { GRADE_COLOR, tw, VACATION } from "~/features/hub/areas/grade/palette"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"

export type GradeSuggestionResponse = { day: string; suggestion: GradeSuggestion | null }

/** What one calendar cell shows for one member's day. */
export interface MonthGridDay {
  entry?: CommunityActivity
  grade?: DailyGrade
  planLabel?: string | null
  plannedCardio?: number
  /** Future day that opens the planner in plan-ahead mode (the signed-in user's own calendar only). */
  tapToPlan?: boolean
  /** A vacation day: pink with a palm tree, no grade. */
  vacation?: boolean
}

/** The crew refreshes once a minute while the app is open, as on the web. */
const REFRESH_MS = 60_000

/**
 * The Community month (calendar grades, members, daily standings) and the
 * viewer's private "what gets me the next grade" suggestion. The previous
 * month stays on screen while the next one loads.
 */
function useCommunityMonth(month: string) {
  // Asked by community id, so each community has its own cache and a switch shows it at once.
  const shown = useShownCommunity()
  const community = useApi<CommunityMonth>(shown.ready ? communityMonthPath(month, shown.id) : null, {
    refetchInterval: REFRESH_MS,
  })
  const suggestion = useApi<GradeSuggestionResponse>("/api/grade-suggestion", { refetchInterval: REFRESH_MS })
  return {
    data: community.data ?? null,
    error: community.error != null && community.data == null,
    suggestion: suggestion.data ?? null,
  }
}

/**
 * One community's crew on one day: what its cards need. The hub keeps one
 * crew per community the viewer is in (the others built ahead, out of sight),
 * so each asks for its own community and day rather than the shown ones.
 */
export function useCrewModel(communityId: string | null, activeDate: string) {
  const user = useUser()
  const userId = user.id
  const query = useApi<CommunityMonth>(communityMonthPath(activeDate.slice(0, 7), communityId), {
    refetchInterval: REFRESH_MS,
  })
  const community = query.data ?? null
  const { today } = communityDayView(activeDate, new Date(), community?.viewerTimeZone)
  const results = community?.standings?.daily[activeDate]
  const members: CommunityMember[] = community?.members ?? []
  const ranked = [...members].sort(
    (a, b) => (results?.[a.id]?.rank ?? Infinity) - (results?.[b.id]?.rank ?? Infinity),
  )
  return {
    community,
    activeDate,
    today,
    viewingToday: activeDate === today,
    results,
    ranked,
    userId,
    week: stepsDayKeysEndingAt(activeDate, 7),
  }
}

/** The viewed day's progress snapshot; null until that day's own response is in. */
function useGridProgress(day: string): ProgressSnapshot | null {
  const query = useApi<ProgressSnapshot>(`/api/progress?d=${day}`)
  return query.data && !query.isPlaceholderData ? query.data : null
}

export function useGradeModel() {
  const { activeDate, setActiveDate } = useActiveDate()
  const user = useUser()
  const userId = user.id
  const planAhead = usePlanAhead()
  const { data: community, error, suggestion } = useCommunityMonth(activeDate.slice(0, 7))
  const snapshot = useGridProgress(activeDate)

  const now = new Date()
  const timeZone = community?.viewerTimeZone
  const { today, planning, planningToday } = communityDayView(activeDate, now, timeZone)
  const selected = parseDayKey(activeDate)
  const viewingToday = activeDate === today

  const results = community?.standings?.daily[activeDate]
  const mine = results?.[userId]
  const members: CommunityMember[] = community?.members ?? []
  const me = members.find((member) => member.id === userId)
  // The viewed day is time off: no grade, a "enjoy it" card instead. Read from the crew
  // payload (past trips too) or, before it loads, from today's snapshot.
  const vacation = vacationSpanOn(me?.vacations, activeDate)
  const onVacation = vacation != null || (snapshot?.today.vacation ?? false)
  const grade: DailyGrade | null =
    planning || onVacation ? null : (mine?.grade ?? snapshot?.today.grade ?? null)
  const ranked = [...members].sort(
    (a, b) => (results?.[a.id]?.rank ?? Infinity) - (results?.[b.id]?.rank ?? Infinity),
  )
  const focuses = trainingSplitFocuses(normalizeTrainingSplit(user.trainingSplit))
  const myEntry = community?.days[activeDate]?.[userId]

  return {
    activeDate,
    setActiveDate,
    user,
    userId,
    community,
    /** The crew could not be loaded and nothing is cached. */
    error,
    /** The viewed day's snapshot has arrived (its XP is real, not a placeholder). */
    snapshotReady: snapshot != null,
    timeZone,
    today,
    planning,
    selected,
    viewingToday,
    results,
    mine,
    grade,
    xp: snapshot?.today.xp ?? 0,
    maxXp: snapshot?.today.maxXp ?? 100,
    members,
    me,
    /** The viewed day is a vacation day. */
    onVacation,
    /** yyyy-MM-dd: the first day back from the vacation the viewed day is in. */
    vacationUntil: vacation?.until ?? null,
    /**
     * Everyone, you included, best day first: the first two are always shown,
     * and your own row in its place; the rest on "All".
     */
    ranked,
    next: suggestionForMemberCard({ memberId: userId, viewerId: userId, viewedDay: activeDate, response: suggestion }),
    dayInfo: (day: string): MonthGridDay => {
      const entry = community?.days[day]?.[userId]
      const away = isOnVacation(me?.vacations, day)
      return {
        entry,
        grade: away ? undefined : community?.standings?.daily[day]?.[userId]?.grade,
        planLabel: plannedDayLabel(
          (entry?.training ?? []).filter((session) => session.planned).map((session) => session.name),
          focuses,
        ),
        plannedCardio: entry?.plannedCardioMinutes,
        tapToPlan: planAhead && isFuturePlanDay(day, now, timeZone),
        vacation: away,
      }
    },
    week: stepsDayKeysEndingAt(activeDate, 7),
    myEntry,
    planTarget: todayPlanEditTarget({ planningToday, memberId: userId, viewerId: userId, entry: myEntry }),
    color: onVacation ? VACATION.fill : grade ? GRADE_COLOR[grade] : tw.slate400,
    cue: snapshot?.today.cue ?? null,
  }
}

export type GradeModel = ReturnType<typeof useGradeModel>

/** Completed workouts and cardio minutes for one member across a run of days. */
export function weekTraining(days: CommunityMonth["days"], week: string[], memberId: string) {
  const training = week.map((day) => trainingTotals([days[day]?.[memberId]]))
  return {
    training,
    workoutCount: training.reduce((sum, day) => sum + day.workouts, 0),
    cardioMinutes: Math.round(training.reduce((sum, day) => sum + day.cardioMinutes, 0)),
  }
}
