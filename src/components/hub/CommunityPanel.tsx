"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { addMonths, eachDayOfInterval, endOfMonth, format, startOfMonth } from "date-fns"
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Pencil,
  Scale,
  Sparkles,
  Trophy,
  TrendingDown,
  TrendingUp,
  Minus,
} from "lucide-react"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { CommunityPlanDay } from "@/components/hub/CommunityPlanDay"
import { GradeRulesInfo } from "@/components/hub/GradeRulesInfo"
import {
  DailyGradeBadge,
  GradeCountBadge,
  GradeLetterBadge,
} from "@/components/progress/DailyGradeBadge"
import { Button } from "@/components/ui/button"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import type {
  CommunityActivity,
  CommunityMember,
  CommunityMonth,
  CommunityRecord,
  CommunityStandings,
  CommunityWeight,
  CommunityWeightTrend,
  LeaderboardAverages as MemberAverages,
} from "@/lib/community"
import { gradeFromPoints, trainingTotals } from "@/lib/community"
import type { CommunityPrsResponse } from "@/lib/community-prs"
import { COMMUNITY_START, type DailyGrade } from "@/lib/grid-progress"
import { stepsDayKey, stepsDayKeysEndingAt } from "@/lib/steps-day"
import { cn, formatDate, parseLocalDate } from "@/lib/utils"
import {
  communityDayView,
  isFuturePlanDay,
  plannedDayLabel,
  todayPlanEditTarget,
  type TodayPlanEditTarget,
} from "@/lib/workouts/plan-day"
import { plannedCardioText } from "@/lib/cardio-plan"
import { cardioLineDetails } from "@/lib/cardio"
import {
  gradeSuggestionLabel,
  suggestionForMemberCard,
  type GradeSuggestion,
} from "@/lib/grade-suggestion"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const calendarLegend = [
  { label: "Lifting", workouts: 1, cardioMinutes: 0 },
  { label: "Cardio", workouts: 0, cardioMinutes: 1 },
  { label: "Both", workouts: 1, cardioMinutes: 1 },
]

/** Shared hub `.stagger-1`…`.stagger-7` delay utility for the nth entrance (1-based, capped). */
function stagger(n: number) {
  return `stagger-${Math.min(Math.max(n, 1), 7)}`
}

/**
 * Offset of `el` from the top of `scroller`, ignoring in-flight entrance transforms
 * (`.animate-fade-up` holds content at translateY(14px) until revealed), so scroll
 * targeting lands where it did before the entrance motion existed.
 */
function settledOffsetTop(el: HTMLElement, scroller: HTMLElement) {
  let offset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  for (let node: HTMLElement | null = el; node && node !== scroller; node = node.parentElement) {
    const transform = getComputedStyle(node).transform
    if (transform && transform !== "none") offset -= new DOMMatrixReadOnly(transform).m42
  }
  return offset
}

/**
 * Small, subtle "Edit plan" toggle shown next to the viewer's own planned item today.
 * Only rendered when something is still just a plan (see `todayPlanEditTarget`).
 */
function EditPlanButton({
  open,
  controlsId,
  onToggle,
}: {
  open: boolean
  controlsId: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controlsId}
      onClick={onToggle}
      className="ml-auto inline-flex shrink-0 items-center gap-1 self-center rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground/70 transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Pencil className="size-3" aria-hidden />
      {open ? "Done" : "Edit plan"}
    </button>
  )
}

/** Planner controls for today, shown in the viewer's own card when "Edit plan" is open. */
interface TodayPlanEditor {
  target: TodayPlanEditTarget
  date: string
  userId: string
  trainingSplit?: string | null
  timeZone?: string | null
}

function MemberActivityCard({
  member,
  entry,
  today,
  result,
  week,
  days,
  weightDates,
  index,
  suggestion,
  planEditor,
}: {
  member: CommunityMember
  entry?: CommunityActivity
  today: boolean
  result?: { rank: number; grade: DailyGrade }
  /** Private preview; only ever passed for the signed-in user's own card on their today. */
  suggestion?: GradeSuggestion | null
  week: string[]
  days: CommunityMonth["days"]
  weightDates: string[]
  index: number
  /** Only for the signed-in user's own card on their today, when a plan is still editable. */
  planEditor?: TodayPlanEditor | null
}) {
  const wearable = member.wearable
  const [editOpen, setEditOpen] = useState(false)
  // Nothing left to edit (cleared, started, or logged): close, so it doesn't reopen later.
  if (editOpen && !planEditor) setEditOpen(false)
  const editing = editOpen && planEditor != null
  const controlsId = `community-plan-edit-${member.id}`
  const editTargetKey = !planEditor
    ? null
    : planEditor.target.kind === "workout"
      ? "workout:" + planEditor.target.index
      : "cardio"
  const editButton = (key: string) =>
    editTargetKey === key ? (
      <EditPlanButton
        open={editing}
        controlsId={controlsId}
        onToggle={() => setEditOpen((value) => !value)}
      />
    ) : null
  return (
    <li
      className={cn(
        "animate-fade-up min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:p-4",
        stagger(index + 3),
      )}
    >
      <div className="flex items-start gap-2">
        <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-sm font-semibold">{member.name}</h4>
          {today && (
            <p className="text-xs text-muted-foreground">
              {wearable
                ? wearable.provider +
                  (wearable.needsAttention
                    ? " · Sync needs attention"
                    : wearable.lastSyncAt
                      ? " · Synced " + format(new Date(wearable.lastSyncAt), "MMM d, h:mm a")
                      : " · Waiting for first sync")
                : "No wearable connected"}
            </p>
          )}
        </div>
        {result && (
          <div className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.035] pl-1.5">
            <span
              className="font-semibold tabular-nums text-muted-foreground"
              aria-label={`Daily rank ${result.rank}`}
            >
              #{result.rank}
            </span>
            <DailyGradeBadge grade={result.grade} />
          </div>
        )}
      </div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {today ? "Today’s activity" : "Activity for this day"}
      </p>
      <ul className="space-y-1.5 text-sm text-foreground/85">
        {entry?.training.map((w, i) => (
          <li key={i} className="flex items-start gap-2">
            <Dumbbell className="mt-0.5 size-4 shrink-0 text-amber-300" />
            <span className="min-w-0">
              {w.name}
              {w.planned ? " · Planned" : ""}
              {w.minutes != null ? " · " + w.minutes + " min" : ""}
            </span>
            {editButton("workout:" + i)}
          </li>
        ))}
        {entry?.plannedCardioMinutes != null && (
          <li className="flex items-start gap-2">
            <Activity className="mt-0.5 size-4 shrink-0 text-teal-300/60" />
            <span className="min-w-0">Cardio · Planned · {entry.plannedCardioMinutes} min</span>
            {editButton("cardio")}
          </li>
        )}
        {entry?.cardio.map((c, i) => {
          const details = cardioLineDetails(c)
          return (
            <li key={i} className="flex items-start gap-2">
              <Activity className="mt-0.5 size-4 shrink-0 text-teal-300" />
              <span>
                {c.name} · {details.minutes}
                {details.heartRate != null && (
                  <>
                    {" · "}
                    <span className="inline-flex items-center gap-0.5 whitespace-nowrap tabular-nums">
                      <HeartPulse className="size-3.5 text-rose-300" aria-hidden />
                      <span aria-label={`Average heart rate ${details.heartRate}`}>
                        {details.heartRate}
                      </span>
                    </span>
                  </>
                )}
              </span>
            </li>
          )
        })}
        <li className="flex items-center gap-2">
          <Footprints className="size-4 text-sky-300" />
          {entry?.steps == null ? (
            <span className="text-muted-foreground">No steps received</span>
          ) : (
            entry.steps.toLocaleString() + " steps"
          )}
        </li>
        {entry?.sleepHours != null && (
          <li className="flex items-center gap-2">
            <Moon className="size-4 text-indigo-300" aria-hidden />
            {entry.sleepHours.toLocaleString()} hr sleep
          </li>
        )}
        {entry?.calories != null && (
          <li className="flex items-center gap-2">
            <Flame className="size-4 text-orange-300" aria-hidden />
            {entry.calories.toLocaleString()} calories logged
          </li>
        )}
        {suggestion && <SuggestedActivityRow suggestion={suggestion} />}
      </ul>
      {editing ? (
        <div
          id={controlsId}
          className="space-y-2 rounded-lg border border-white/10 bg-white/[0.02] p-3"
        >
          <p className="text-[11px] leading-snug text-muted-foreground/65">
            Swap or clear what’s still just a plan. Workouts you’ve started or finished and
            cardio you’ve logged stay as they are.
          </p>
          <CommunityPlanDay
            key={planEditor.userId + planEditor.date}
            date={planEditor.date}
            userId={planEditor.userId}
            trainingSplit={normalizeTrainingSplit(planEditor.trainingSplit)}
            timeZone={planEditor.timeZone}
            inline
          />
        </div>
      ) : null}
      <MemberWeek member={member} week={week} days={days} weightDates={weightDates} />
    </li>
  )
}

function SuggestionIcon({ suggestion }: { suggestion: GradeSuggestion }) {
  const className = "mt-0.5 size-4 shrink-0 text-muted-foreground"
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
  if (kind === "steps") return <Footprints className={className} aria-hidden />
  if (kind === "cardio") return <Activity className={className} aria-hidden />
  if (kind === "food") return <Flame className={className} aria-hidden />
  return <Dumbbell className={className} aria-hidden />
}

/**
 * Greyed-out hypothetical row: the cheapest addition (or combo)
 * that lifts the day into the next grade band. Pure
 * preview, visible only to the day owner; it never touches the real grade or data.
 */
function SuggestedActivityRow({ suggestion }: { suggestion: GradeSuggestion }) {
  const label = gradeSuggestionLabel(suggestion)
  return (
    <li
      className="flex items-start gap-2 rounded-md border border-dashed border-white/15 px-1.5 py-1 text-muted-foreground opacity-70"
      aria-label={`Suggested: ${label}, grade ${suggestion.grade}`}
    >
      <SuggestionIcon suggestion={suggestion} />
      <span className="min-w-0 flex-1">
        {label} ·{" "}
        <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1 text-[10px] font-semibold uppercase tracking-wide">
          <Sparkles className="size-2.5" aria-hidden />
          Suggested
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 self-center" aria-hidden>
        <ArrowRight className="size-3.5 text-muted-foreground" />
        <GradeLetterBadge grade={suggestion.grade} />
      </span>
    </li>
  )
}

type LeaderboardRange = "month" | "allTime" | "prs"

const leaderboardRanges: { value: LeaderboardRange; label: string }[] = [
  { value: "month", label: "This Month" },
  { value: "allTime", label: "All Time" },
  { value: "prs", label: "PRs" },
]

/** Group PR podiums (top three per curated lift), loaded when the PRs segment opens. */
function CommunityPrBoard({ members, userId }: { members: CommunityMember[]; userId: string }) {
  const [data, setData] = useState<CommunityPrsResponse | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    apiFetch("/api/community/prs", { cache: "no-store", signal: request.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Request failed")
        return res.json() as Promise<CommunityPrsResponse>
      })
      .then((result) => {
        if (request.signal.aborted) return
        setData(result)
        setError(false)
      })
      .catch(() => {
        if (!request.signal.aborted) setError(true)
      })
    return () => request.abort()
  }, [retry])

  if (!data) {
    return error ? (
      <div role="alert" className="flex items-center justify-between gap-3 p-4 text-sm">
        Could not load PRs.
        <Button size="sm" variant="outline" onClick={() => setRetry((n) => n + 1)}>
          Retry
        </Button>
      </div>
    ) : (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        Loading PRs…
      </p>
    )
  }
  const byId = new Map(members.map((member) => [member.id, member]))
  return (
    <div className="space-y-3">
      {data.lifts.map((lift, liftIndex) => {
        const podium = lift.podium.filter((entry) => byId.has(entry.userId))
        return (
          <section
            key={lift.id}
            aria-labelledby={"community-pr-" + lift.id}
            className={cn(
              "animate-fade-up rounded-xl border border-white/10 bg-white/[0.025] p-3",
              stagger(liftIndex + 2),
            )}
          >
            <h4
              id={"community-pr-" + lift.id}
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <Dumbbell className="size-4 shrink-0 text-amber-300" aria-hidden />
              {lift.label}
            </h4>
            {podium.length ? (
              <ol className="mt-2 divide-y divide-white/10">
                {podium.map((entry) => {
                  const member = byId.get(entry.userId)!
                  return (
                    <li
                      key={entry.userId}
                      className="grid min-h-12 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 py-2 text-sm"
                    >
                      <span
                        className={cn(
                          "text-center font-kelly-slab text-base tabular-nums text-muted-foreground",
                          entry.rank === 1 && "text-primary",
                        )}
                      >
                        #{entry.rank}
                      </span>
                      <div className="flex min-w-0 items-center gap-2">
                        <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
                        <div className="min-w-0">
                          <p className="break-words font-semibold">
                            {member.name}
                            {member.id === userId && (
                              <span className="ml-1.5 text-[10px] font-medium text-primary">
                                You
                              </span>
                            )}
                          </p>
                          {entry.machine && (
                            <p className="truncate text-xs text-muted-foreground">
                              {entry.machine}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold tabular-nums text-amber-200">
                          {entry.weight.toLocaleString()}{" "}
                          <span className="text-[10px] font-medium text-muted-foreground">
                            lb × {entry.reps}
                          </span>
                        </p>
                        {entry.day && (
                          <p className="text-[11px] tabular-nums text-muted-foreground">
                            <time dateTime={entry.day}>
                              {format(parseLocalDate(entry.day), "MMM d, yyyy")}
                            </time>
                          </p>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">No PRs logged yet.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

function CommunityLeaderboard({
  standings,
  members,
  userId,
}: {
  standings: CommunityStandings
  members: CommunityMember[]
  userId: string
}) {
  const [range, setRange] = useState<LeaderboardRange>("month")
  const showPrs = range === "prs"
  // The toggle only swaps ranking and the XP figure; per-member stats below stay all-time.
  const ranks = (range === "month" ? standings.monthRanks : standings.accountRanks) ?? {}
  const xpById = (range === "month" ? standings.monthXp : standings.accountXp) ?? {}
  const xpMonth = standings.xpMonth ?? stepsDayKey().slice(0, 7)
  const ranked = [...members].sort(
    (a, b) => (ranks[a.id] ?? Infinity) - (ranks[b.id] ?? Infinity),
  )
  const rankColumns =
    "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[3rem_minmax(0,1fr)_7rem] sm:gap-4"
  const yourXp = xpById[userId] ?? 0
  const nextMember = ranked.filter((member) => (xpById[member.id] ?? 0) > yourXp).at(-1)
  const xpToPass = nextMember ? xpById[nextMember.id] - yourXp + 1 : null
  return (
    <section aria-labelledby="community-leaderboard-title">
      <header className="animate-fade-up stagger-1 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="community-leaderboard-title" className="font-kelly-slab text-2xl">
            Leaderboard
          </h3>
          <div
            role="group"
            aria-label="Leaderboard view"
            className="inline-flex shrink-0 rounded-lg border border-white/15 bg-white/[0.03] p-0.5"
          >
            {leaderboardRanges.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={range === value}
                onClick={() => setRange(value)}
                className={cn(
                  "min-h-7 rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-300",
                  range === value
                    ? "bg-amber-300/15 text-amber-200"
                    : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {showPrs
            ? "Top three heaviest sets on the big lifts, all time"
            : range === "month"
              ? `XP earned in ${format(parseLocalDate(xpMonth + "-01"), "MMMM yyyy")}`
              : `XP earned since ${format(parseLocalDate(COMMUNITY_START), "MMM d, yyyy")}`}
        </p>
        {!showPrs && nextMember && xpToPass != null && (
          <p className="mt-2 break-words text-sm font-medium text-primary">
            {xpToPass.toLocaleString()} XP to pass {nextMember.name}
          </p>
        )}
        {!showPrs && (
          <details className="mt-2 text-xs leading-relaxed text-muted-foreground">
            <summary className="cursor-pointer">How averages are calculated</summary>
            <p className="mt-1">
              The This Month / All Time toggle only changes the ranking and the Total XP number:
              This Month counts XP earned in the current calendar month, All Time counts XP earned
              since {format(parseLocalDate(COMMUNITY_START), "MMM d, yyyy")}.
            </p>
            <p className="mt-1">
              The stats under each name and the A and S badge counts are always all-time, whichever
              way the toggle is set. Steps, workouts and cardio are averaged over calendar days
              since Community launched or the member joined, whichever came later. Weekly averages
              use at least one week. Calories only include days with food logged.
            </p>
            <p className="mt-1">
              Average day grade scores every graded day (S 4, A 3, B 2, C 1, F 0) and averages them.
              It rounds to the nearest letter, and only reads as S at 3.9 or higher. Days with a
              zero day score aren&apos;t graded.
            </p>
          </details>
        )}
      </header>
      {showPrs ? (
        <CommunityPrBoard members={members} userId={userId} />
      ) : (
        <>
          <div
            className={cn(
              rankColumns,
              "animate-fade-up stagger-2 border-b border-white/15 px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground",
            )}
            aria-hidden
          >
            <span className="text-center">Rank</span>
            <span>Member</span>
            <span className="text-right">Total XP</span>
          </div>
          <ol className="divide-y divide-white/10">
            {ranked.map((member, index) => {
              const rank = ranks[member.id]
              const isYou = member.id === userId
              return (
                <li
                  key={member.id}
                  className={cn(
                    rankColumns,
                    "animate-fade-up min-h-14 px-1 py-2.5 text-sm",
                    stagger(index + 3),
                    rank === 1 && "bg-linear-to-r from-primary/[0.08] to-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "text-center font-kelly-slab text-base tabular-nums text-muted-foreground",
                      rank === 1 && "text-primary",
                    )}
                  >
                    {rank == null ? <span aria-label="Unranked">—</span> : `#${rank}`}
                  </span>
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
                    <div className="min-w-0">
                      <p className="break-words font-semibold">
                        {member.name}
                        {isYou && (
                          <span className="ml-1.5 text-[10px] font-medium text-primary">You</span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Level {standings.levels[member.id] ?? 0}
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 text-right font-semibold tabular-nums text-foreground">
                    {(xpById[member.id] ?? 0).toLocaleString()}{" "}
                    <span className="text-[10px] font-medium text-muted-foreground">XP</span>
                  </p>
                  <LeaderboardAverages averages={standings.accountAverages?.[member.id]} />
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}

function LeaderboardAverages({ averages }: { averages?: MemberAverages }) {
  if (!averages) return null
  const grades = averages.grades as MemberAverages["grades"] | undefined
  const average = (value: number, digits = 0) =>
    value.toLocaleString(undefined, { maximumFractionDigits: digits })
  // Only grades the member has actually earned get a chip; zero counts render nothing.
  const earnedGrades = (
    [
      { grade: "A", count: grades?.aDays ?? 0 },
      { grade: "S", count: grades?.sDays ?? 0 },
    ] as const
  ).filter(({ count }) => count > 0)
  const gradeBadges =
    earnedGrades.length > 0 ? (
      <div
        role="group"
        aria-label="All-time grades"
        className="mt-1 flex flex-wrap items-center gap-1.5"
      >
        {earnedGrades.map(({ grade, count }) => (
          <GradeCountBadge key={grade} grade={grade} count={count} />
        ))}
      </div>
    ) : null
  const stats: { label: string; value: string; color: string; badges?: ReactNode }[] = [
    { label: "Steps / day", value: average(averages.dailySteps), color: "text-sky-200" },
    {
      label: "Workouts / week",
      value: average(averages.weeklyWorkouts, 1),
      color: "text-amber-200",
    },
    {
      label: "Cardio min / week",
      value: average(averages.weeklyCardioMinutes, 1),
      color: "text-teal-200",
      badges: gradeBadges,
    },
    {
      label: "Calories / logged day",
      value: averages.dailyCalories == null ? "—" : average(averages.dailyCalories),
      color: "text-rose-200",
    },
    {
      label: "Avg day grade",
      value:
        grades?.averagePoints == null
          ? "—"
          : `${gradeFromPoints(grades.averagePoints)} · ${average(grades.averagePoints, 1)}`,
      color: "text-violet-200",
    },
  ]
  return (
    <div className="col-start-2 col-span-2 min-w-0 pb-1">
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 sm:grid-cols-3">
        {stats.map(({ label, value, color, badges }) => (
          <div key={label} className="min-w-0">
            <dt className="text-[10px] leading-tight text-muted-foreground">{label}</dt>
            <dd className={cn("font-medium tabular-nums", color)}>{value}</dd>
            {badges && <dd>{badges}</dd>}
          </div>
        ))}
      </dl>
      {averages.calorieDays > 0 && (
        <p className="mt-1 text-[10px] text-muted-foreground">
          Calories on goal on {averages.calorieTargetDays} of {averages.calorieDays} logged{" "}
          {averages.calorieDays === 1 ? "day" : "days"}
        </p>
      )}
    </div>
  )
}

function trainingDayStyle(workouts: number, cardioMinutes: number) {
  if (workouts > 0 && cardioMinutes > 0) {
    return {
      label: "Workout and cardio completed",
      className: "bg-linear-to-br from-amber-300/20 from-50% to-teal-300/20 to-50% font-bold",
    }
  }
  if (workouts > 0) {
    return { label: "Workout completed", className: "bg-amber-300/20 font-bold text-amber-200" }
  }
  if (cardioMinutes > 0) {
    return { label: "Cardio only", className: "bg-teal-300/20 font-bold text-teal-200" }
  }
  return { label: "No training logged", className: "bg-white/5 text-muted-foreground" }
}

/**
 * A weight-private member's 30-day change, shown where other members' latest weigh-in
 * goes. Neutral styling: a loss or gain isn't graded as good or bad.
 */
function MemberWeightTrend({ trend }: { trend: CommunityWeightTrend }) {
  const Trend = trend.change === 0 ? Minus : trend.change < 0 ? TrendingDown : TrendingUp
  const range =
    format(parseLocalDate(trend.from), "MMM d") + " – " + format(parseLocalDate(trend.to), "MMM d")
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2.5 py-2">
      <div>
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
          <Scale className="size-3" aria-hidden /> Weight trend · {trend.windowDays} days
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{range}</p>
      </div>
      <span
        title={"Change over the last " + trend.windowDays + " days"}
        className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-foreground"
      >
        <Trend className="size-3.5" aria-hidden />
        {trend.change === 0
          ? "Steady"
          : (trend.change > 0 ? "+" : "−") + Math.abs(trend.change) + " " + trend.unit}
        <span className="sr-only"> over the last {trend.windowDays} days</span>
      </span>
    </div>
  )
}

function MemberWeek({
  member,
  days,
  week,
  weightDates,
}: {
  member: CommunityMember
  days: CommunityMonth["days"]
  week: string[]
  weightDates: string[]
}) {
  const training = week.map((day) => trainingTotals([days[day]?.[member.id]]))
  const workoutCount = training.reduce((sum, day) => sum + day.workouts, 0)
  const cardioMinutes = Math.round(training.reduce((sum, day) => sum + day.cardioMinutes, 0))
  const weights: CommunityWeight[] = []
  for (const date of weightDates) {
    const weight = days[date]?.[member.id]?.weights.at(-1)
    if (weight) weights.push(weight)
    if (weights.length === 2) break
  }
  weights.push(...(member.previousWeights ?? []).slice(0, 2 - weights.length))
  const [latest, previous] = weights
  const unitKey = (unit: string) => (/^lbs?$/i.test(unit) ? "lb" : unit.toLowerCase())
  const change =
    latest && previous && unitKey(latest.unit) === unitKey(previous.unit)
      ? Math.round((latest.value - previous.value) * 10) / 10
      : null
  const Trend = change === null || change === 0 ? Minus : change < 0 ? TrendingDown : TrendingUp

  return (
    <div className="space-y-3 border-t border-white/10 pt-3">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Last 7 days
        </p>
        <ul aria-label="Training over the last seven days" className="mt-1.5 flex gap-1">
          {week.map((day, index) => {
            const { workouts, cardioMinutes } = training[index]
            const { label, className } = trainingDayStyle(workouts, cardioMinutes)
            return (
              <li
                key={day}
                title={format(parseLocalDate(day), "MMM d") + " · " + label}
                className={cn(
                  "animate-scale-in grid size-6 place-items-center rounded-md text-[10px]",
                  stagger(index + 1),
                  className,
                )}
              >
                <span className="sr-only">
                  {format(parseLocalDate(day), "EEEE, MMM d")}: {label}
                </span>
                <span aria-hidden>{format(parseLocalDate(day), "EEEEE")}</span>
              </li>
            )
          })}
        </ul>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {workoutCount} {workoutCount === 1 ? "workout" : "workouts"} · {cardioMinutes} min cardio
        </p>
      </div>
      {member.weightPrivate ? (
        member.weightTrend ? (
          <MemberWeightTrend trend={member.weightTrend} />
        ) : null
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-300/[0.06] px-2.5 py-2">
          <div>
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
              <Scale className="size-3 text-violet-300" aria-hidden /> Latest weigh-in
            </p>
            {latest ? (
              <p className="mt-0.5 font-semibold tabular-nums">
                {latest.value} {latest.unit}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  · {format(parseLocalDate(latest.date), "MMM d, yyyy")}
                </span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm text-muted-foreground">No weigh-in yet</p>
            )}
          </div>
          {change !== null && latest && (
            <span
              title="Change from the previous weigh-in day"
              className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-violet-200"
            >
              <Trend className="size-3.5" aria-hidden />
              {change === 0
                ? "Steady"
                : (change > 0 ? "+" : "−") + Math.abs(change) + " " + latest.unit}
              <span className="sr-only"> compared with the previous weigh-in day</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function recordText(mark: CommunityRecord, set: CommunityRecord["best"]) {
  if (mark.basis === "bodyweight") return set.reps + " reps"
  const unit =
    mark.basis === "assisted"
      ? "lb assist"
      : mark.basis === "per-hand"
        ? "lb/hand"
        : mark.basis === "added"
          ? "lb added"
          : "lb"
  return set.weight + " " + unit + " × " + set.reps
}

function CommunityBoard({
  month,
  userId,
  view,
  setView,
  memberId,
  setMemberId,
}: {
  month: string
  userId: string
  view: "calendar" | "leaderboard"
  setView: (view: "calendar" | "leaderboard") => void
  memberId: string
  setMemberId: (id: string) => void
}) {
  const { activeDate, setActiveDate, goToday } = useActiveDate()
  const { user } = useUser()
  const [data, setData] = useState<CommunityMonth | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let controller: AbortController
    async function load() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const res = await apiFetch("/api/community?month=" + month, {
          cache: "no-store",
          signal: request.signal,
        })
        if (!res.ok) throw new Error("Request failed")
        const result: CommunityMonth = await res.json()
        if (!request.signal.aborted) {
          setData(result)
          setError(false)
        }
      } catch {
        if (!request.signal.aborted) setError(true)
      }
    }
    void load()
    window.addEventListener("focus", load)
    window.addEventListener("grid:log-saved", load)
    const refresh = () => {
      if (document.visibilityState === "visible") void load()
    }
    const interval = window.setInterval(refresh, 60_000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      controller?.abort()
      window.removeEventListener("focus", load)
      window.removeEventListener("grid:log-saved", load)
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [month, retry])

  // The viewer's own private suggestion for their today. Refetched whenever the community
  // data refreshes (focus, log saves, the minute poll) so it follows newly logged activity.
  const [suggestion, setSuggestion] = useState<{
    day: string
    suggestion: GradeSuggestion | null
  } | null>(null)
  useEffect(() => {
    if (!data) return
    const request = new AbortController()
    apiFetch("/api/grade-suggestion", { cache: "no-store", signal: request.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((result) => {
        if (!request.signal.aborted) setSuggestion(result)
      })
      .catch(() => {})
    return () => request.abort()
  }, [data])

  const selected = parseLocalDate(activeDate)
  const first = startOfMonth(selected)
  const dates = eachDayOfInterval({ start: first, end: endOfMonth(first) })
  const members = data?.members.filter((m) => !memberId || memberId === m.id) ?? []
  // Everything keys off the viewer's 5am tracking day in their own timezone, the same day
  // the server grades and the grade-suggestion route scores. Future days (after it) open
  // the planning panel instead of the activity view; today keeps the activity view with
  // the same planning panel (collapsed) above it, so a plan made for today can still be
  // swapped or cleared until 5am. Planning only ever targets the signed-in user's own days.
  const viewerTimeZone = data?.viewerTimeZone
  const now = new Date()
  const { today, planning, planningToday } = communityDayView(activeDate, now, viewerTimeZone)
  const focuses = trainingSplitFocuses(normalizeTrainingSplit(user?.trainingSplit))
  const results = data?.standings?.daily[activeDate]
  const dayMembers = [...members].sort(
    (a, b) => (results?.[a.id]?.rank ?? Infinity) - (results?.[b.id]?.rank ?? Infinity),
  )
  const week = stepsDayKeysEndingAt(activeDate, 7)
  const weightDates = Object.keys(data?.days ?? {})
    .filter((day) => day <= activeDate)
    .sort()
    .reverse()
  const marks = data?.records.filter((mark) => !memberId || mark.userId === memberId) ?? []
  const names = new Map(members.map((m) => [m.id, m.name]))
  const changeMonth = (n: number) => setActiveDate(formatDate(addMonths(first, n)))
  const scrollBody = useRef<HTMLDivElement>(null)
  const dayHeading = useRef<HTMLHeadingElement>(null)
  /** Select a calendar date and bring that day's member activity into view. */
  function openDay(day: string) {
    setActiveDate(day)
    const heading = dayHeading.current
    const scroller = scrollBody.current
    if (!heading || !scroller) return
    requestAnimationFrame(() => {
      const offset = settledOffsetTop(heading, scroller)
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      scroller.scrollTo({
        top: scroller.scrollTop + offset - 8,
        behavior: reduceMotion ? "auto" : "smooth",
      })
      heading.focus({ preventScroll: true })
    })
  }
  function changeView(next: typeof view) {
    if (next === view) return
    if (scrollBody.current) scrollBody.current.scrollTop = 0
    setView(next)
  }
  const viewButton =
    "inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-teal-300"
  return (
    <>
      <div className="animate-fade-up flex shrink-0 items-center justify-between gap-2 border-b border-white/10 pb-2">
        <h2 className="min-w-0 truncate font-kelly-slab text-xl sm:text-2xl">Community</h2>
        <div
          role="group"
          aria-label="Community view"
          className="ml-auto flex shrink-0 items-center gap-0.5"
        >
          <button
            type="button"
            aria-pressed={view === "calendar"}
            onClick={() => changeView("calendar")}
            className={cn(
              viewButton,
              view === "calendar"
                ? "bg-teal-300/10 text-teal-200"
                : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
            )}
          >
            <CalendarDays className="hidden size-3.5 min-[360px]:block" aria-hidden /> Calendar
          </button>
          <button
            type="button"
            aria-pressed={view === "leaderboard"}
            onClick={() => changeView("leaderboard")}
            className={cn(
              viewButton,
              view === "leaderboard"
                ? "bg-amber-300/10 text-amber-200"
                : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
            )}
          >
            <Trophy className="hidden size-3.5 min-[360px]:block" aria-hidden /> Leaderboard
          </button>
        </div>
      </div>
      <div
        ref={scrollBody}
        data-community-scroll=""
        className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-1 pb-5 pt-3"
      >
        {error && (
          <div
            role="alert"
            className="glass flex items-center justify-between gap-3 rounded-xl p-3 text-sm"
          >
            Could not refresh Community.
            <Button size="sm" variant="outline" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </Button>
          </div>
        )}
        {view === "leaderboard" ? (
          <div key="leaderboard" className="motion-safe:animate-fade-up">
            {data ? (
              <CommunityLeaderboard
                standings={data.standings}
                members={data.members}
                userId={userId}
              />
            ) : (
              <p role="status" className="p-4 text-sm text-muted-foreground">
                {error ? "Leaderboard unavailable." : "Loading standings…"}
              </p>
            )}
          </div>
        ) : (
          <div key="calendar" className="space-y-4 motion-safe:animate-fade-up">
            <section className="animate-fade-up stagger-1 glass-panel overflow-hidden">
              <div className="bg-gradient-to-br from-teal-300/[0.055] to-transparent p-4 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-medium text-muted-foreground">Activity calendar</h2>
                    <p className="mt-1 font-kelly-slab text-xl sm:text-3xl">
                      <time dateTime={month}>{format(first, "MMMM yyyy")}</time>
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Previous month"
                      onClick={() => changeMonth(-1)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={goToday}>
                      Today
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Next month"
                      onClick={() => changeMonth(1)}
                    >
                      <ChevronRight />
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                  {weekdays.map((day) => (
                    <span
                      key={day}
                      className="pb-1 text-center text-[10px] uppercase text-muted-foreground"
                    >
                      {day}
                    </span>
                  ))}
                  {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => (
                    <span key={"blank" + i} />
                  ))}
                  {dates.map((date) => {
                    const day = formatDate(date)
                    const entries = data?.days[day] ?? {}
                    // Same encoding as the member card's "Last 7 days" strip. Always the
                    // signed-in user's own day, independent of the member filter below.
                    const { workouts, cardioMinutes } = trainingTotals([entries[userId]])
                    const { label, className } = trainingDayStyle(workouts, cardioMinutes)
                    // The signed-in user's day grade from the server's daily standings, which
                    // only list graded days up to today (no entry = no badge).
                    const grade = data?.standings?.daily[day]?.[userId]?.grade
                    // Planned label (e.g. BACK), same as the planner's rotation grid.
                    const planLabel = plannedDayLabel(
                      (entries[userId]?.training ?? [])
                        .filter((session) => session.planned)
                        .map((session) => session.name),
                      focuses,
                    )
                    // Planned cardio (display only; never counted in the cell color above).
                    const plannedCardio = entries[userId]?.plannedCardioMinutes
                    const planText = [
                      planLabel,
                      plannedCardio != null ? plannedCardioText(plannedCardio) : null,
                    ]
                      .filter(Boolean)
                      .join(" and ")
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={day === activeDate}
                        aria-current={day === today ? "date" : undefined}
                        aria-label={
                          format(date, "MMMM d, yyyy") +
                          ", " +
                          label +
                          (grade ? ", grade " + grade : "") +
                          (planText ? ", planned " + planText : "") +
                          (isFuturePlanDay(day, now, viewerTimeZone) ? ", tap to plan" : "")
                        }
                        title={
                          format(date, "MMM d") +
                          " · " +
                          label +
                          (grade ? " · Grade " + grade : "") +
                          (planText ? " · Planned " + planText : "")
                        }
                        onClick={() => openDay(day)}
                        className={cn(
                          "relative grid min-h-11 place-items-center rounded-lg border border-transparent text-sm tabular-nums transition-[filter,border-color] hover:z-10 hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:min-h-14",
                          className,
                          day === activeDate && "border-primary ring-1 ring-primary/60",
                          day === today &&
                            "font-bold underline decoration-primary/65 underline-offset-2",
                        )}
                      >
                        {date.getDate()}
                        {(planLabel || plannedCardio != null) && (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0.5 bottom-0.5 truncate text-center text-[7px] font-bold uppercase leading-none tracking-[0.04em] text-primary no-underline sm:bottom-1 sm:text-[9px]"
                          >
                            {planLabel}
                            {plannedCardio != null && (
                              // Teal = cardio, as in the calendar legend. "+C" next to a
                              // planned lift, the full word when cardio is the only plan.
                              <span className="text-teal-300">{planLabel ? "+C" : "Cardio"}</span>
                            )}
                          </span>
                        )}
                        {grade && (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute right-0 top-0 z-20 flex translate-x-1/2 -translate-y-1/2 rounded-[4px] bg-background shadow-[0_1px_3px_rgba(0,0,0,0.55)]"
                          >
                            <GradeLetterBadge
                              grade={grade}
                              className="size-3.5 rounded-[4px] sm:size-4"
                              letterClassName="text-[8px] font-normal sm:text-[9px]"
                            />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {calendarLegend.map((item) => (
                    <span key={item.label} className="flex items-center gap-1.5">
                      <i
                        className={cn(
                          "size-3 rounded-sm",
                          trainingDayStyle(item.workouts, item.cardioMinutes).className,
                        )}
                      />
                      {item.label}
                    </span>
                  ))}
                </div>
                <select
                  aria-label="Filter by member"
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  disabled={!data}
                  className="mt-3 min-h-9 max-w-full rounded-lg border border-white/15 bg-background px-2 text-xs text-foreground"
                >
                  <option value="">All members</option>
                  {data?.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </section>
            <section className="min-w-0">
              <div className="animate-fade-up stagger-2 mb-3 flex items-start justify-between gap-2">
                <h3
                  ref={dayHeading}
                  tabIndex={-1}
                  className="min-w-0 scroll-mt-2 text-lg font-semibold"
                >
                  {planning
                    ? "Plan your day"
                    : activeDate === today
                      ? "Today’s activity"
                      : "Member activity"}{" "}
                  <span className="block text-sm font-normal text-muted-foreground">
                    {format(selected, "EEEE, MMM d")}
                  </span>
                </h3>
                {!planning && <GradeRulesInfo />}
              </div>
              {planning ? (
                <CommunityPlanDay
                  key={userId + activeDate}
                  date={activeDate}
                  userId={userId}
                  trainingSplit={user?.trainingSplit}
                  timeZone={viewerTimeZone}
                />
              ) : data ? (
                dayMembers.length ? (
                  <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {dayMembers.map((m, index) => {
                      const entry = data.days[activeDate]?.[m.id]
                      const target = todayPlanEditTarget({
                        planningToday,
                        memberId: m.id,
                        viewerId: userId,
                        entry,
                      })
                      return (
                        <MemberActivityCard
                          key={m.id}
                          index={index}
                          member={m}
                          entry={entry}
                          today={activeDate === today}
                          result={results?.[m.id]}
                          week={week}
                          days={data.days}
                          weightDates={weightDates}
                          suggestion={suggestionForMemberCard({
                            memberId: m.id,
                            viewerId: userId,
                            viewedDay: activeDate,
                            response: suggestion,
                          })}
                          planEditor={
                            target
                              ? {
                                  target,
                                  date: activeDate,
                                  userId,
                                  trainingSplit: user?.trainingSplit,
                                  timeZone: viewerTimeZone,
                                }
                              : null
                          }
                        />
                      )
                    })}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No members match this selection.</p>
                )
              ) : (
                <p role="status" className="text-sm text-muted-foreground">
                  {error ? "Activity unavailable." : "Loading activity…"}
                </p>
              )}
            </section>
            {data && (
              <details className="animate-fade-up stagger-3 glass-panel group overflow-hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-6 [&::-webkit-details-marker]:hidden">
                  <h2 className="flex items-center gap-3 text-lg font-semibold">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-300/10">
                      <Trophy className="size-4 text-amber-300" aria-hidden />
                    </span>
                    Personal records
                  </h2>
                  <ChevronDown
                    className="size-5 shrink-0 text-muted-foreground motion-safe:transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <div className="space-y-3 border-t border-white/10 p-4 sm:px-6">
                  <p className="text-xs text-muted-foreground">
                    First marks and new best sets in {format(first, "MMMM yyyy")}.
                  </p>
                  {marks.length ? (
                    <ul className="grid gap-3 lg:grid-cols-2">
                      {marks.map((r, i) => (
                        <li
                          key={i}
                          className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-white/[0.025] p-3"
                        >
                          <div className="min-w-0 flex-1 basis-32 space-y-1">
                            <p className="break-words text-sm font-semibold">
                              {r.exercise}
                              {r.machine && " · " + r.machine}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {names.get(r.userId)} · {format(parseLocalDate(r.day), "MMM d")}
                            </p>
                          </div>
                          <div className="ml-auto space-y-1 text-right">
                            <p className="text-sm font-semibold tabular-nums text-amber-200">
                              {recordText(r, r.best)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {r.previous ? "Previous " + recordText(r, r.previous) : "First mark"}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No personal records logged this month.
                    </p>
                  )}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </>
  )
}

export function CommunityPanel() {
  const { user } = useUser()
  const { activeDate } = useActiveDate()
  const [memberId, setMemberId] = useState("")
  const [view, setView] = useState<"calendar" | "leaderboard">("calendar")
  const month = activeDate.slice(0, 7)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {user ? (
        <CommunityBoard
          key={user.id + month}
          month={month}
          userId={user.id}
          view={view}
          setView={setView}
          memberId={memberId}
          setMemberId={setMemberId}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Choose a profile to view Community.</p>
      )}
    </div>
  )
}
