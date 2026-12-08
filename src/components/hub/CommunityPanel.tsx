"use client"

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react"
import { addMonths, eachDayOfInterval, endOfMonth, format, startOfMonth } from "date-fns"
import {
  Activity,
  ArrowRight,
  CalendarDays,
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
  X,
} from "lucide-react"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { CommunityPlanDay } from "@/components/hub/CommunityPlanDay"
import {
  HUB_MOTION_EASING,
  HUB_MOTION_MS,
  HubCollapse,
  readHubMotionRect,
  useHubOriginMorph,
  type HubMotionRect,
} from "@/components/hub/HubMotion"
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
  CommunityStandings,
  CommunityWeight,
  CommunityWeightTrend,
  LeaderboardAverages as MemberAverages,
} from "@/lib/community"
import { gradeFromPoints, trainingTotals } from "@/lib/community"
import type { CommunityMemberMonth, MemberStandingPeriod } from "@/lib/community"
import type { CommunityPrsResponse, MemberPrPlacement } from "@/lib/community-prs"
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
  expanded,
  dimmed,
  onToggleExpand,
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
  /**
   * This member is selected: their month is expanded in the calendar panel above, so the
   * card folds down to its header row (the expanded area's header carries the rest).
   */
  expanded: boolean
  /** Another member is selected: this card fades back (still tappable to switch). */
  dimmed: boolean
  /** Select (or, when expanded, deselect) this member; `from` is the tapped row's rect. */
  onToggleExpand: (from: HubMotionRect | null) => void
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
  const headerRow = useRef<HTMLButtonElement>(null)
  return (
    // The entrance (`animate-fade-up`) stays on the <li>; the select/dim motion lives on the
    // inner wrapper so the two transforms never fight.
    <li className={cn("animate-fade-up min-w-0", stagger(index + 3))}>
      <div
        className={cn(
          "min-w-0 rounded-xl border bg-white/[0.025] p-3 motion-reduce:transition-none sm:p-4",
          expanded ? "border-primary/45 bg-primary/[0.04]" : "border-white/10",
          dimmed && "scale-[0.97] opacity-40 hover:opacity-70 focus-within:opacity-70",
        )}
        style={memberMotionStyle("opacity, transform, border-color, background-color")}
      >
        <div className="flex items-start gap-2">
          <button
            ref={headerRow}
            type="button"
            onClick={() => onToggleExpand(readHubMotionRect(headerRow.current))}
            aria-expanded={expanded}
            aria-controls={MEMBER_EXPAND_ID}
            aria-label={
              expanded ? `Close ${member.name}’s month` : `Show ${member.name}’s month`
            }
            className="-m-1 flex min-w-0 flex-1 items-start gap-2 rounded-lg p-1 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-primary"
          >
            <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
            <div className="min-w-0 flex-1">
              <h4 className="flex items-center gap-1 break-words text-sm font-semibold">
                {member.name}
                <ChevronRight
                  className={cn(
                    "size-3.5 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none",
                    expanded && "-rotate-90 text-primary",
                  )}
                  aria-hidden
                />
              </h4>
              {expanded ? (
                <p className="text-xs text-primary/80">Month open above · tap to close</p>
              ) : today ? (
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
              ) : null}
            </div>
          </button>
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
        {/* Folds away (kept mounted) while this member's month is open above. */}
        <HubCollapse open={!expanded}>
          <div className="space-y-3 pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {today ? "Today’s activity" : "Activity for this day"}
            </p>
            <MemberDayActivityList entry={entry} suggestion={suggestion} editButton={editButton} />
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
          </div>
        </HubCollapse>
      </div>
    </li>
  )
}

/**
 * One member's activity for a day: the day-detail list on Community member cards and in
 * the expanded member month. `suggestion` and `editButton` are only ever passed for the
 * signed-in user's own card; without them the list is purely read-only.
 */
function MemberDayActivityList({
  entry,
  suggestion,
  editButton,
}: {
  entry?: CommunityActivity
  suggestion?: GradeSuggestion | null
  /** Renders the "Edit plan" toggle for a planned item key ("workout:<i>" | "cardio"). */
  editButton?: (key: string) => ReactNode
}) {
  return (
    <ul className="space-y-1.5 text-sm text-foreground/85">
      {entry?.training.map((w, i) => (
        <li key={i} className="flex items-start gap-2">
          <Dumbbell className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <span className="min-w-0">
            {w.name}
            {w.planned ? " · Planned" : ""}
            {w.minutes != null ? " · " + w.minutes + " min" : ""}
          </span>
          {editButton?.("workout:" + i)}
        </li>
      ))}
      {entry?.plannedCardioMinutes != null && (
        <li className="flex items-start gap-2">
          <Activity className="mt-0.5 size-4 shrink-0 text-teal-300/60" />
          <span className="min-w-0">Cardio · Planned · {entry.plannedCardioMinutes} min</span>
          {editButton?.("cardio")}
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

/** Month title with previous / Today / next controls (Community calendar and member month). */
function CommunityMonthNav({
  eyebrow,
  first,
  onChangeMonth,
  onToday,
}: {
  eyebrow: string
  first: Date
  onChangeMonth: (n: number) => void
  onToday: () => void
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <div>
        <h2 className="text-xs font-medium text-muted-foreground">{eyebrow}</h2>
        <p className="mt-1 font-kelly-slab text-xl sm:text-3xl">
          <time dateTime={format(first, "yyyy-MM")}>{format(first, "MMMM yyyy")}</time>
        </p>
      </div>
      <div className="flex items-center gap-0.5">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Previous month"
          onClick={() => onChangeMonth(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button size="sm" variant="ghost" onClick={onToday}>
          Today
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Next month"
          onClick={() => onChangeMonth(1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}

interface MonthGridDay {
  /** The one member whose day this cell shows (training colour encoding). */
  entry?: CommunityActivity
  grade?: DailyGrade
  planLabel?: string | null
  plannedCardio?: number
  /** Future day that opens the planner (the signed-in user's own calendar only). */
  tapToPlan?: boolean
}

/**
 * Month grid of day cells: training colour (same encoding as the member card's "Last 7
 * days" strip), corner grade badge and optional planned label, plus the colour legend.
 */
function CommunityMonthGrid({
  first,
  activeDate,
  today,
  onSelect,
  dayInfo,
}: {
  first: Date
  activeDate: string
  today: string
  onSelect: (day: string) => void
  dayInfo: (day: string) => MonthGridDay
}) {
  const dates = eachDayOfInterval({ start: first, end: endOfMonth(first) })
  return (
    <>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {weekdays.map((day) => (
          <span key={day} className="pb-1 text-center text-[10px] uppercase text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => (
          <span key={"blank" + i} />
        ))}
        {dates.map((date) => {
          const day = formatDate(date)
          const { entry, grade, planLabel, plannedCardio, tapToPlan } = dayInfo(day)
          const { workouts, cardioMinutes } = trainingTotals([entry])
          const { label, className } = trainingDayStyle(workouts, cardioMinutes)
          const planText = [planLabel, plannedCardio != null ? plannedCardioText(plannedCardio) : null]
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
                (tapToPlan ? ", tap to plan" : "")
              }
              title={
                format(date, "MMM d") +
                " · " +
                label +
                (grade ? " · Grade " + grade : "") +
                (planText ? " · Planned " + planText : "")
              }
              onClick={() => onSelect(day)}
              className={cn(
                "relative grid min-h-11 place-items-center rounded-lg border border-transparent text-sm tabular-nums transition-[filter,border-color,background-color,color] duration-500 motion-reduce:transition-none hover:z-10 hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:min-h-14",
                className,
                day === activeDate && "border-primary ring-1 ring-primary/60",
                day === today && "font-bold underline decoration-primary/65 underline-offset-2",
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
    </>
  )
}

const monthGradeOrder: DailyGrade[] = ["S", "A", "B", "C", "F"]

/** `id` of the expanded member area (the member cards' `aria-controls`). */
const MEMBER_EXPAND_ID = "community-member-expand"

/** Hub motion timing (HubMotion's duration and easing) for CSS transitions in this panel. */
function memberMotionStyle(properties: string): CSSProperties {
  return {
    transitionProperty: properties,
    transitionDuration: `${HUB_MOTION_MS}ms`,
    transitionTimingFunction: HUB_MOTION_EASING,
  }
}

/**
 * A selected member's read-only month from `/api/community/member-month` (days, grades,
 * standing, PR placements, plans). Null while loading or when no member is selected.
 */
function useMemberMonth(memberId: string | null, month: string) {
  const [state, setState] = useState<{
    key: string
    data: CommunityMemberMonth | null
    error: string | null
  } | null>(null)
  const [retry, setRetry] = useState(0)
  const key = memberId ? memberId + "|" + month : null
  useEffect(() => {
    if (!memberId || !key) return
    const request = new AbortController()
    apiFetch(
      "/api/community/member-month?userId=" + encodeURIComponent(memberId) + "&month=" + month,
      { cache: "no-store", signal: request.signal },
    )
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error || "Could not load this member’s month.")
        }
        return res.json() as Promise<CommunityMemberMonth>
      })
      .then((data) => {
        if (!request.signal.aborted) setState({ key, data, error: null })
      })
      .catch((err: unknown) => {
        if (request.signal.aborted) return
        const error = err instanceof Error ? err.message : "Could not load this member’s month."
        // Keep the last good month for this member on a failed refresh.
        setState((prev) => (prev?.key === key && prev.data ? prev : { key, data: null, error }))
      })
    return () => request.abort()
  }, [memberId, month, key, retry])
  const current = state && state.key === key ? state : null
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    retry: () => setRetry((n) => n + 1),
  }
}

/**
 * Height + opacity reveal for the expanded member header (the HubCollapse grid-rows
 * technique). While open its content may overflow, so the header can travel in from the
 * tapped member card (`useHubOriginMorph`) instead of being clipped by the growing row.
 */
function MemberExpandReveal({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className="grid motion-reduce:transition-none"
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        transitionProperty: "grid-template-rows, opacity",
        // Fade in quickly (the header is already travelling); fade out with the collapse.
        transitionDuration: `${HUB_MOTION_MS}ms, ${open ? 240 : HUB_MOTION_MS}ms`,
        transitionTimingFunction: HUB_MOTION_EASING,
      }}
      aria-hidden={!open}
      inert={!open}
    >
      <div className={cn("min-h-0", !open && "overflow-hidden")}>{children}</div>
    </div>
  )
}

function formatGradeAverage(points: number | null) {
  return points == null
    ? "—"
    : `${gradeFromPoints(points)} · ${points.toLocaleString(undefined, { maximumFractionDigits: 1 })}`
}

/** One leaderboard period (This Month / All Time): rank of N, XP and average day grade. */
function MemberStandingTile({
  label,
  period,
  memberCount,
  index,
}: {
  label: string
  period: MemberStandingPeriod
  memberCount: number
  index: number
}) {
  return (
    <div
      className={cn(
        "animate-scale-in min-w-0 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2",
        stagger(index + 1),
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-0.5 flex items-baseline gap-1.5">
        <span
          className={cn(
            "font-kelly-slab text-xl tabular-nums",
            period.rank === 1 ? "text-primary" : "text-foreground",
          )}
        >
          {period.rank == null ? <span aria-label="Unranked">—</span> : `#${period.rank}`}
        </span>
        {period.rank != null && memberCount > 1 && (
          <span className="text-[11px] text-muted-foreground">of {memberCount}</span>
        )}
        <span className="ml-auto text-xs font-medium tabular-nums text-foreground/85">
          {period.xp.toLocaleString()}{" "}
          <span className="text-[10px] text-muted-foreground">XP</span>
        </span>
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        Avg day grade{" "}
        <span className="font-medium tabular-nums text-violet-200">
          {formatGradeAverage(period.grades.averagePoints)}
        </span>
      </p>
    </div>
  )
}

/**
 * Header of the expanded member area: who's selected, their Leaderboard standing, and the
 * ways back. It travels in from the tapped card's header row (`origin`), the hub's
 * shared-element morph, and collapses in place on close.
 */
function MemberExpandHeader({
  member,
  data,
  error,
  origin,
  motionKey,
  onClose,
  onRetry,
}: {
  member: CommunityMember
  data: CommunityMemberMonth | null
  error: string | null
  origin: HubMotionRect | null
  motionKey: string
  onClose: () => void
  onRetry: () => void
}) {
  const ref = useHubOriginMorph<HTMLDivElement>(origin, motionKey, {
    durationMs: HUB_MOTION_MS,
    scale: false,
  })
  const standing = data?.standing
  const xpMonthLabel = standing
    ? format(parseLocalDate(standing.xpMonth + "-01"), "MMMM")
    : "This month"
  return (
    <div ref={ref} className="relative z-20 mb-4 border-b border-white/10 pb-4">
      <button
        type="button"
        onClick={onClose}
        className="mb-2 inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
      >
        <ChevronLeft className="size-3.5" aria-hidden /> Back to Community
      </button>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${member.name}’s month`}
          className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-primary"
        >
          <UserProfileAvatar user={member} size="md" noPhotoStyle="color" />
          <div className="min-w-0">
            <h3 id="member-expand-title" className="break-words text-lg font-semibold leading-tight">
              {member.name}
            </h3>
            <p className="text-xs text-muted-foreground">
              {standing ? `Level ${standing.level} · read-only month` : "Read-only month"}
            </p>
          </div>
        </button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Close member month"
          onClick={onClose}
          className="shrink-0"
        >
          <X />
        </Button>
      </div>
      {standing ? (
        <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Leaderboard standing">
          <MemberStandingTile
            label={xpMonthLabel}
            period={standing.month}
            memberCount={standing.memberCount}
            index={0}
          />
          <MemberStandingTile
            label="All time"
            period={standing.allTime}
            memberCount={standing.memberCount}
            index={1}
          />
        </div>
      ) : error ? (
        <div role="alert" className="mt-3 flex items-center justify-between gap-3 text-sm">
          {error}
          <Button size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          Loading standing…
        </p>
      )}
    </div>
  )
}

/** The member's spots on the group PR board (top three per curated lift). */
function MemberPrPlacements({ prs }: { prs: MemberPrPlacement[] }) {
  return (
    <div className="animate-fade-up stagger-3 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <Trophy className="size-4 shrink-0 text-amber-300" aria-hidden /> PR board
      </h4>
      {prs.length ? (
        <ul className="mt-2 divide-y divide-white/10">
          {prs.map((pr) => (
            <li key={pr.liftId} className="flex items-center gap-2 py-2 text-sm">
              <span
                className={cn(
                  "w-8 shrink-0 text-center font-kelly-slab text-base tabular-nums text-muted-foreground",
                  pr.rank === 1 && "text-primary",
                )}
              >
                #{pr.rank}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{pr.label}</p>
                {pr.machine && (
                  <p className="truncate text-xs text-muted-foreground">{pr.machine}</p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular-nums text-amber-200">
                  {pr.weight.toLocaleString()}{" "}
                  <span className="text-[10px] font-medium text-muted-foreground">
                    lb × {pr.reps}
                  </span>
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  <time dateTime={pr.day}>{format(parseLocalDate(pr.day), "MMM d, yyyy")}</time>
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Not on the PR board yet.</p>
      )}
    </div>
  )
}

/** Upcoming planned days in the viewed month (read-only; planning stays on your own calendar). */
function MemberUpcomingPlans({
  plans,
  today,
  onSelectDay,
}: {
  plans: CommunityMemberMonth["plans"]
  today: string
  onSelectDay: (day: string) => void
}) {
  const upcoming = Object.entries(plans)
    .filter(([day]) => day >= today)
    .sort(([a], [b]) => a.localeCompare(b))
  return (
    <div className="animate-fade-up stagger-2 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden /> Plans
      </h4>
      {upcoming.length ? (
        <ul className="mt-2 space-y-1">
          {upcoming.map(([day, plan]) => (
            <li key={day}>
              <button
                type="button"
                onClick={() => onSelectDay(day)}
                className="flex w-full items-start gap-2 rounded-md px-1 py-1 text-left text-sm transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-primary"
              >
                <time
                  dateTime={day}
                  className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground"
                >
                  {format(parseLocalDate(day), "EEE MMM d")}
                </time>
                <span className="min-w-0 text-foreground/85">
                  {[
                    ...plan.workouts,
                    ...(plan.cardioMinutes != null ? [plannedCardioText(plan.cardioMinutes)] : []),
                  ].join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Nothing planned for the rest of this month.</p>
      )}
    </div>
  )
}

/**
 * Below the grid while a member is expanded: the selected day's detail (same read-only list
 * as the cards), the month's grade counts, upcoming plans and PR board placements.
 */
function MemberExpandDetail({
  data,
  error,
  fallbackEntry,
  fallbackGrade,
  activeDate,
  today,
  first,
  dayHeading,
  onSelectDay,
}: {
  data: CommunityMemberMonth | null
  error: string | null
  /** The member's day from the Community payload (same serializer) until `data` loads. */
  fallbackEntry?: CommunityActivity
  fallbackGrade?: DailyGrade
  activeDate: string
  today: string
  first: Date
  dayHeading: RefObject<HTMLHeadingElement | null>
  onSelectDay: (day: string) => void
}) {
  const entry = data ? data.days[activeDate] : fallbackEntry
  const grade = data ? data.grades[activeDate] : fallbackGrade
  const summary = data?.summary
  const future = activeDate > today
  return (
    <div className="space-y-3 pt-4">
      <section className="animate-fade-up stagger-1 min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <h4 ref={dayHeading} tabIndex={-1} className="min-w-0 scroll-mt-2 text-sm font-semibold">
            {future ? "Planned for this day" : activeDate === today ? "Today’s activity" : "Activity for this day"}
            <span className="block text-xs font-normal text-muted-foreground">
              {format(parseLocalDate(activeDate), "EEEE, MMM d")}
            </span>
          </h4>
          {grade && <DailyGradeBadge grade={grade} />}
        </div>
        {data || fallbackEntry ? (
          future && !entry ? (
            <p className="text-sm text-muted-foreground">Nothing planned yet.</p>
          ) : (
            <MemberDayActivityList entry={entry} />
          )
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {error ? "Activity unavailable." : "Loading activity…"}
          </p>
        )}
      </section>
      {summary && (
        <div className="animate-fade-up stagger-2 rounded-xl border border-white/10 bg-white/[0.025] p-3 sm:p-4">
          <p className="text-xs text-muted-foreground">
            {format(first, "MMMM")} avg day grade{" "}
            <span className="font-medium tabular-nums text-violet-200">
              {formatGradeAverage(summary.averagePoints)}
            </span>
            {" · "}
            {summary.gradedDays} graded {summary.gradedDays === 1 ? "day" : "days"}
          </p>
          <div
            role="group"
            aria-label={`Grades in ${format(first, "MMMM yyyy")}`}
            className="mt-1.5 flex flex-wrap items-center gap-1.5"
          >
            {monthGradeOrder.map((letter) => (
              <GradeCountBadge
                key={letter}
                grade={letter}
                count={summary.counts[letter]}
                period="this month"
                className={cn(summary.counts[letter] === 0 && "opacity-45")}
              />
            ))}
          </div>
        </div>
      )}
      {data && <MemberUpcomingPlans plans={data.plans} today={today} onSelectDay={onSelectDay} />}
      {data && <MemberPrPlacements prs={data.prs} />}
    </div>
  )
}

function CommunityBoard({
  month,
  userId,
  view,
  setView,
  memberId,
  setMemberId,
  expandedMemberId,
  setExpandedMemberId,
}: {
  month: string
  userId: string
  view: "calendar" | "leaderboard"
  setView: (view: "calendar" | "leaderboard") => void
  memberId: string
  setMemberId: (id: string) => void
  /** Member expanded in place (tapped card); null shows the Community calendar. */
  expandedMemberId: string | null
  setExpandedMemberId: (id: string | null) => void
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

  // In-place member expansion. `shownMemberId` outlives the selection so the expanded area
  // keeps its content while it collapses; `origin` is the tapped card row the header
  // travels from (null after a month change remounts the board: no replayed flight).
  const [shownMemberId, setShownMemberId] = useState(expandedMemberId)
  if (expandedMemberId && expandedMemberId !== shownMemberId) setShownMemberId(expandedMemberId)
  const [origin, setOrigin] = useState<{ rect: HubMotionRect | null; key: number } | null>(null)
  const expanded = expandedMemberId != null
  const memberMonth = useMemberMonth(expandedMemberId, month)
  const shownMember =
    data?.members.find((m) => m.id === shownMemberId) ??
    (memberMonth.data?.member.id === shownMemberId ? memberMonth.data.member : null)

  const selected = parseLocalDate(activeDate)
  const first = startOfMonth(selected)
  const members = data?.members.filter((m) => !memberId || memberId === m.id) ?? []
  // Everything keys off the viewer's 5am tracking day in their own timezone, the same day
  // the server grades and the grade-suggestion route scores. Future days (after it) open
  // the planning panel instead of the activity view; today keeps the activity view with
  // the same planning panel (collapsed) above it, so a plan made for today can still be
  // swapped or cleared until 5am. Planning only ever targets the signed-in user's own days,
  // so it's off while another member's month is expanded.
  const viewerTimeZone = data?.viewerTimeZone
  const now = new Date()
  const dayView = communityDayView(activeDate, now, viewerTimeZone)
  const { today, planningToday } = dayView
  const planning = dayView.planning && !expanded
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
  const changeMonth = (n: number) => setActiveDate(formatDate(addMonths(first, n)))
  const scrollBody = useRef<HTMLDivElement>(null)
  const dayHeading = useRef<HTMLHeadingElement>(null)
  const memberDayHeading = useRef<HTMLHeadingElement>(null)
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  /** Select a calendar date and bring that day's activity (or the expanded member's) into view. */
  function openDay(day: string) {
    setActiveDate(day)
    const heading = expanded ? memberDayHeading.current : dayHeading.current
    const scroller = scrollBody.current
    if (!heading || !scroller) return
    requestAnimationFrame(() => {
      const offset = settledOffsetTop(heading, scroller)
      scroller.scrollTo({
        top: scroller.scrollTop + offset - 8,
        behavior: reduceMotion() ? "auto" : "smooth",
      })
      heading.focus({ preventScroll: true })
    })
  }
  /**
   * Expand a member in place (from their card's header row), or collapse back to the
   * board with null. Expanding glides the board up to the expanded header.
   */
  function expandMember(id: string | null, from: HubMotionRect | null = null) {
    setExpandedMemberId(id)
    setOrigin(id ? { rect: from, key: (origin?.key ?? 0) + 1 } : null)
    if (id) scrollBody.current?.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" })
  }
  function changeView(next: typeof view) {
    // "Calendar" also collapses an expanded member, back to the Community calendar.
    if (next === "calendar" && expanded) expandMember(null)
    if (next === view) return
    if (scrollBody.current) scrollBody.current.scrollTop = 0
    setView(next)
  }
  // Escape collapses an expanded member, like the close control.
  useEffect(() => {
    if (!expanded) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpandedMemberId(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [expanded, setExpandedMemberId])

  const memberData = memberMonth.data
  /** The expanded member's day: their month payload once loaded, the same Community data until then. */
  function memberDayInfo(id: string, day: string): MonthGridDay {
    if (memberData) {
      const plan = memberData.plans[day]
      return {
        entry: memberData.days[day],
        grade: memberData.grades[day],
        planLabel: plan?.label,
        plannedCardio: plan?.cardioMinutes ?? undefined,
      }
    }
    return { entry: data?.days[day]?.[id], grade: data?.standings?.daily[day]?.[id]?.grade }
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
            <section
              id={MEMBER_EXPAND_ID}
              aria-labelledby={expanded ? "member-expand-title" : undefined}
              className="animate-fade-up stagger-1 glass-panel"
              // While a member is expanded the header travels in from their card below, so
              // the panel must not clip it (and paints above the cards it passes over).
              style={expanded ? { overflow: "visible", zIndex: 10 } : undefined}
            >
              <div className="rounded-[inherit] bg-gradient-to-br from-teal-300/[0.055] to-transparent p-4 sm:p-6">
                <MemberExpandReveal open={expanded && shownMember != null}>
                  {shownMember && (
                    <MemberExpandHeader
                      member={shownMember}
                      data={memberData}
                      error={memberMonth.error}
                      origin={origin?.rect ?? null}
                      motionKey={shownMember.id + ":" + (origin?.key ?? 0)}
                      onClose={() => expandMember(null)}
                      onRetry={memberMonth.retry}
                    />
                  )}
                </MemberExpandReveal>
                <CommunityMonthNav
                  eyebrow={
                    expanded && shownMember ? `${shownMember.name}’s calendar` : "Activity calendar"
                  }
                  first={first}
                  onChangeMonth={changeMonth}
                  onToday={goToday}
                />
                <CommunityMonthGrid
                  first={first}
                  activeDate={activeDate}
                  today={today}
                  onSelect={openDay}
                  dayInfo={(day) => {
                    // The same grid instance switches to the expanded member's days (read-only:
                    // their planned labels, never "tap to plan"); cells cross-fade colours.
                    if (expandedMemberId) return memberDayInfo(expandedMemberId, day)
                    const entry = data?.days[day]?.[userId]
                    // Planned cardio (display only; never counted in the cell color).
                    return {
                      // Always the signed-in user's own day, independent of the member filter below.
                      entry,
                      // The signed-in user's day grade from the server's daily standings, which
                      // only list graded days up to today (no entry = no badge).
                      grade: data?.standings?.daily[day]?.[userId]?.grade,
                      // Planned label (e.g. BACK), same as the planner's rotation grid.
                      planLabel: plannedDayLabel(
                        (entry?.training ?? [])
                          .filter((session) => session.planned)
                          .map((session) => session.name),
                        focuses,
                      ),
                      plannedCardio: entry?.plannedCardioMinutes,
                      tapToPlan: isFuturePlanDay(day, now, viewerTimeZone),
                    }
                  }}
                />
                <HubCollapse open={!expanded}>
                  <select
                    aria-label="Filter by member"
                    value={memberId}
                    onChange={(e) => setMemberId(e.target.value)}
                    disabled={!data || expanded}
                    className="mt-3 min-h-9 max-w-full rounded-lg border border-white/15 bg-background px-2 text-xs text-foreground"
                  >
                    <option value="">All members</option>
                    {data?.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </HubCollapse>
                <HubCollapse open={expanded && shownMember != null}>
                  {shownMemberId && (
                    <MemberExpandDetail
                      key={shownMemberId}
                      data={memberData}
                      error={memberMonth.error}
                      fallbackEntry={data?.days[activeDate]?.[shownMemberId]}
                      fallbackGrade={data?.standings?.daily[activeDate]?.[shownMemberId]?.grade}
                      activeDate={activeDate}
                      today={today}
                      first={first}
                      dayHeading={memberDayHeading}
                      onSelectDay={openDay}
                    />
                  )}
                </HubCollapse>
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
                      const isExpanded = expandedMemberId === m.id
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
                            target && !expanded
                              ? {
                                  target,
                                  date: activeDate,
                                  userId,
                                  trainingSplit: user?.trainingSplit,
                                  timeZone: viewerTimeZone,
                                }
                              : null
                          }
                          expanded={isExpanded}
                          dimmed={expanded && !isExpanded}
                          onToggleExpand={(from) => expandMember(isExpanded ? null : m.id, from)}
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
  // Lives here, above the per-month board, so an expanded member survives month navigation.
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null)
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
          expandedMemberId={expandedMemberId}
          setExpandedMemberId={setExpandedMemberId}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Choose a profile to view Community.</p>
      )}
    </div>
  )
}