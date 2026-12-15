"use client"

import { useId, useState } from "react"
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
  Users,
} from "lucide-react"
import { GradeLetterBadge } from "@/components/progress/DailyGradeBadge"
import {
  CommunityMonthGrid,
  CommunityMonthNav,
  HubMemberMonth,
  MemberActivityCard,
  trainingDayStyle,
} from "@/components/hub/CommunityPanel"
import { CommunityPlanDay } from "@/components/hub/CommunityPlanDay"
import { GradeRulesInfo } from "@/components/hub/GradeRulesInfo"
import { HubCollapse } from "@/components/hub/HubMotion"
import { FeedAreaTitle, FeedMoreToggle } from "@/components/hub/HubFeed"
import { HubLeaderboard } from "@/components/hub/HubLeaderboard"
import {
  OwnWearableLine,
  OwnWearableSyncButton,
  useOwnWearable,
} from "@/components/hub/OwnWearableStatus"
import type { GradeSuggestionResponse } from "@/components/hub/useHubFeedData"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import { trainingTotals, type CommunityMember, type CommunityMonth } from "@/lib/community"
import { plannedCardioText } from "@/lib/cardio-plan"
import {
  gradeSuggestionFamily,
  gradeSuggestionLabel,
  suggestionForMemberCard,
  type GradeSuggestion,
} from "@/lib/grade-suggestion"
import type { DailyGrade, ProgressSnapshot } from "@/lib/grid-progress"
import { stepsDayKeysEndingAt } from "@/lib/steps-day"
import { canShiftMonthForward, shiftViewedMonth } from "@/lib/viewed-date"
import {
  communityDayView,
  isFuturePlanDay,
  plannedDayLabel,
  todayPlanEditTarget,
} from "@/lib/workouts/plan-day"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"
import { CommunityBar } from "@/components/communities/CommunityBar"
import { cn, formatDate, parseLocalDate } from "@/lib/utils"

/** One colour per grade, shared by the emblem ring, glow and hero wash. */
const GRADE_COLOR: Record<DailyGrade, string> = {
  S: "#facc15",
  A: "#34d399",
  B: "#38bdf8",
  C: "#a78bfa",
  F: "#fb7185",
}

const GRADE_LINE: Record<DailyGrade, string> = {
  S: "Full combo. Everything landed.",
  A: "Strong day.",
  B: "Solid. One more push for an A.",
  C: "On the board. Keep building.",
  F: "Nothing counted yet.",
}

export type GradeHeroProps = {
  snapshot: ProgressSnapshot | null
  community: CommunityMonth | null
  suggestion: GradeSuggestionResponse | null
}

/** Everything the hero pieces derive from the viewed day. Null until a profile is active. */
function useGradeHeroModel({ snapshot, community, suggestion }: GradeHeroProps) {
  const { activeDate, setActiveDate } = useActiveDate()
  const { user } = useUser()
  if (!user) return null
  const userId = user.id

  const now = new Date()
  const timeZone = community?.viewerTimeZone
  const { today, planning, planningToday } = communityDayView(activeDate, now, timeZone)
  const selected = parseLocalDate(activeDate)
  const viewingToday = activeDate === today

  const results = community?.standings?.daily[activeDate]
  const mine = results?.[userId]
  const grade: DailyGrade | null = planning ? null : (mine?.grade ?? snapshot?.today.grade ?? null)
  const members = community?.members ?? []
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
    now,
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
    me: members.find((member) => member.id === userId),
    /**
     * Everyone, you included, best day first: the first two are always shown,
     * and your own row in its place; the rest on "All".
     */
    ranked,
    next: suggestionForMemberCard({
      memberId: userId,
      viewerId: userId,
      viewedDay: activeDate,
      response: suggestion,
    }),
    dayInfo: (day: string) => {
      const entry = community?.days[day]?.[userId]
      return {
        entry,
        grade: community?.standings?.daily[day]?.[userId]?.grade,
        planLabel: plannedDayLabel(
          (entry?.training ?? []).filter((session) => session.planned).map((session) => session.name),
          focuses,
        ),
        plannedCardio: entry?.plannedCardioMinutes,
        tapToPlan: isFuturePlanDay(day, now, timeZone),
      }
    },
    week: stepsDayKeysEndingAt(activeDate, 7),
    weightDates: Object.keys(community?.days ?? {})
      .filter((day) => day <= activeDate)
      .sort()
      .reverse(),
    myEntry,
    planTarget: todayPlanEditTarget({
      planningToday,
      memberId: userId,
      viewerId: userId,
      entry: myEntry,
    }),
    color: grade ? GRADE_COLOR[grade] : "#94a3b8",
    cue: snapshot?.today.cue ?? null,
  }
}

/**
 * The first thing on the hub: the day's grade, what lifts it, and the grade
 * calendar (which also plans future days).
 */
export function HubGradeHero(props: GradeHeroProps) {
  const model = useGradeHeroModel(props)
  const [monthOpen, setMonthOpen] = useState(false)
  const calendarId = useId()
  // The crew leaderboard grows inside the hero from its rank chip; it mounts on
  // first open (its bars grow in) and then stays.
  const [boardOpen, setBoardOpen] = useState(false)
  const [boardMounted, setBoardMounted] = useState(false)
  if (boardOpen && !boardMounted) setBoardMounted(true)
  const boardId = useId()
  const ownWearable = useOwnWearable(model?.userId ?? null, model?.me?.wearable)
  if (!model) return null
  const {
    activeDate,
    setActiveDate,
    user,
    userId,
    timeZone,
    today,
    planning,
    selected,
    viewingToday,
    mine,
    grade,
    xp,
    maxXp,
    members,
    next,
    dayInfo,
    color,
    cue,
    me,
    myEntry,
    planTarget,
    week,
    weightDates,
  } = model
  const { community } = props
  const first = startOfMonth(selected)
  const changeMonth = (n: number) => {
    if (n > 0 && !canShiftMonthForward(activeDate, today)) return
    setActiveDate(shiftViewedMonth(activeDate, n, today))
  }
  const weekDays = eachDayOfInterval({
    start: startOfWeek(selected, { weekStartsOn: 1 }),
    end: endOfWeek(selected, { weekStartsOn: 1 }),
  })

  return (
    <div className="space-y-4">
      {/* ── Grade ─────────────────────────────────────────────── */}
      <div
        className="hub-grade-hero relative isolate overflow-hidden rounded-3xl border border-white/[0.09] p-4 sm:p-5"
        style={{ "--grade-color": color } as React.CSSProperties}
      >
        <div className="flex items-center gap-4">
          <GradeEmblem grade={grade} fraction={planning ? 0 : xp / Math.max(maxXp, 1)} color={color} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="type-hud-micro truncate">
                {planning ? (
                  "Planning"
                ) : viewingToday ? (
                  <>
                    Today<span className="max-[359px]:sr-only">’s grade</span>
                  </>
                ) : (
                  format(selected, "EEE, MMM d")
                )}
              </p>
              {!planning && <GradeRulesInfo />}
            </div>
            {planning ? (
              <>
                <p className="mt-1 text-lg font-semibold leading-tight text-foreground">
                  {format(selected, "EEEE, MMM d")}
                </p>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">
                  Set up the workout and cardio for this day below.
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span
                    key={xp}
                    className="ui-value-change text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums text-foreground"
                  >
                    {Math.round(xp)}
                  </span>
                  <span className="text-xs text-muted-foreground">/ {maxXp} XP</span>
                </p>
                <p className="mt-1.5 text-[13px] font-medium leading-snug text-foreground/85">
                  {grade ? GRADE_LINE[grade] : "Log something to earn a grade."}
                </p>
                {members.length > 1 && community?.standings && (
                  <button
                    type="button"
                    aria-expanded={boardOpen}
                    aria-controls={boardId}
                    aria-label={boardOpen ? "Hide the leaderboard" : "Show the leaderboard"}
                    onClick={() => setBoardOpen((open) => !open)}
                    className="hub-rank-chip ui-press mt-2 inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border pl-2 pr-1.5 text-[11px] touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
                    data-open={boardOpen ? "" : undefined}
                  >
                    <Trophy className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">
                      {mine ? (
                        <>
                          <span className="font-semibold tabular-nums">#{mine.rank}</span> of {members.length}
                          <span className="max-[359px]:hidden"> {viewingToday ? "today" : "that day"}</span>
                        </>
                      ) : (
                        "Leaderboard"
                      )}
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 shrink-0 transition-transform duration-300 motion-reduce:transition-none",
                        boardOpen && "rotate-180",
                      )}
                      aria-hidden
                    />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {community?.standings && members.length > 1 && (
          <HubCollapse open={boardOpen} durationMs={420}>
            <div id={boardId} inert={!boardOpen}>
              {boardMounted && (
                <HubLeaderboard standings={community.standings} members={members} userId={userId} />
              )}
            </div>
          </HubCollapse>
        )}

        {next && <NextGradeRow suggestion={next} />}
        {!next && !planning && cue && (
          <p className="mt-3 border-t border-white/[0.07] pt-3 text-xs leading-snug text-muted-foreground">
            {cue}
          </p>
        )}

        {/* Your own day, as on your Community card but without a card of its own. */}
        {!planning &&
          (community && me ? (
            <ul className="mt-3 border-t border-white/[0.07] pt-3">
              <MemberActivityCard
                index={0}
                member={me}
                entry={myEntry}
                today={viewingToday}
                result={mine}
                week={week}
                days={community.days}
                weightDates={weightDates}
                suggestion={null}
                planEditor={
                  planTarget
                    ? {
                        target: planTarget,
                        date: activeDate,
                        userId,
                        trainingSplit: user.trainingSplit,
                        timeZone,
                      }
                    : null
                }
                expanded={false}
                dimmed={false}
                // Your own month is the grade calendar's: your name opens it.
                headerAction={{
                  label: monthOpen ? "Show this week in the grade calendar" : "Show your month",
                  open: monthOpen,
                  controls: calendarId,
                }}
                onToggleExpand={() => setMonthOpen((open) => !open)}
                compact
                bare
                // Your wearable: how long since it synced, and a button to sync it now.
                wearableLine={<OwnWearableLine wearable={ownWearable.line} />}
                wearableAction={
                  ownWearable.line ? (
                    <OwnWearableSyncButton userId={userId} wearable={ownWearable} />
                  ) : null
                }
              />
            </ul>
          ) : (
            <div role="status" aria-label="Loading your activity" aria-busy className="skeleton mt-3 h-24 rounded-xl" />
          ))}
      </div>

      {/* ── Calendar ──────────────────────────────────────────── */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CalendarDays className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{monthOpen ? "Grade calendar" : format(selected, "MMMM yyyy")}</span>
          </p>
          <button
            type="button"
            aria-expanded={monthOpen}
            aria-controls={calendarId}
            onClick={() => setMonthOpen((open) => !open)}
            className="ui-press inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-[11px] font-medium text-foreground/85 hover:border-white/20 hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-primary"
          >
            {monthOpen ? "Week" : "Month"}
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform duration-300 motion-reduce:transition-none",
                monthOpen && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </div>

        <HubCollapse open={!monthOpen} durationMs={420}>
          <div
            className="grid grid-cols-7 gap-1 pb-0.5 pt-1.5"
            role="group"
            aria-label="This week"
            inert={monthOpen}
          >
            {weekDays.map((date) => {
              const day = formatDate(date)
              const info = dayInfo(day)
              const { workouts, cardioMinutes } = trainingTotals([info.entry])
              const style = trainingDayStyle(workouts, cardioMinutes)
              const planned = Boolean(info.planLabel) || info.plannedCardio != null
              const planText = [
                info.planLabel,
                info.plannedCardio != null ? plannedCardioText(info.plannedCardio) : null,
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
                    format(date, "EEEE, MMMM d") +
                    ", " +
                    style.label +
                    (info.grade ? ", grade " + info.grade : "") +
                    (planText ? ", planned " + planText : "") +
                    (info.tapToPlan ? ", tap to plan" : "")
                  }
                  onClick={() => setActiveDate(day)}
                  className="group flex min-w-0 flex-col items-center gap-1 rounded-xl pb-1 pt-0.5 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span
                    className={cn(
                      "text-[10px] uppercase",
                      day === today ? "font-semibold text-primary" : "text-muted-foreground",
                    )}
                  >
                    {format(date, "EEEEE")}
                  </span>
                  <span
                    className={cn(
                      "relative grid aspect-square w-full max-w-11 place-items-center rounded-xl border border-transparent text-sm tabular-nums transition-[filter,border-color,background-color] duration-300 group-hover:brightness-125 motion-reduce:transition-none",
                      style.className,
                      day === activeDate && "border-primary ring-1 ring-primary/60",
                    )}
                  >
                    {date.getDate()}
                    {info.grade && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute -right-1 -top-1 flex rounded-[5px] bg-background shadow-[0_1px_3px_rgba(0,0,0,0.55)]"
                      >
                        <GradeLetterBadge
                          grade={info.grade}
                          className="size-4 rounded-[5px]"
                          letterClassName="text-[9px] font-normal"
                        />
                      </span>
                    )}
                    {planned && (
                      <span
                        aria-hidden
                        className="absolute bottom-[3px] left-1/2 h-[3px] w-3 -translate-x-1/2 rounded-full bg-primary"
                      />
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </HubCollapse>

        <HubCollapse open={monthOpen} durationMs={520}>
          <div id={calendarId} inert={!monthOpen} className="px-1.5 pt-1">
            <CommunityMonthNav
              first={first}
              onChangeMonth={changeMonth}
              canGoNext={canShiftMonthForward(activeDate, today)}
            />
            <CommunityMonthGrid
              first={first}
              activeDate={activeDate}
              today={today}
              onSelect={setActiveDate}
              dayInfo={dayInfo}
            />
          </div>
        </HubCollapse>

        <HubCollapse open={planning} durationMs={520}>
          {planning && (
            <div className="mt-3 border-t border-white/[0.07] pt-3">
              <p className="mb-2 text-sm font-semibold text-foreground">
                Plan {format(selected, "EEEE, MMM d")}
              </p>
              <CommunityPlanDay
                key={userId + activeDate}
                date={activeDate}
                userId={userId}
                trainingSplit={normalizeTrainingSplit(user.trainingSplit)}
                timeZone={timeZone}
                inline
              />
            </div>
          )}
        </HubCollapse>
      </div>

    </div>
  )
}

/** Crew members shown before "See all" pulls in the rest. */
const CREW_PEEK_COUNT = 2

/** `id` of the crew list that "See all" grows (the toggles' `aria-controls`). */
const CREW_REST_ID = "hub-crew-rest"

/**
 * The hub's activity section shows you, then the crew. The More toggle in its
 * header grows the section in place to hold everyone (like every area's full
 * view, it holds the section while open).
 */
export type CrewFeedProps = GradeHeroProps & {
  /** Everyone is shown, not just the first two. */
  crewOpen: boolean
  onCrewOpenChange: (open: boolean) => void
}

/** The crew's colour (its header icon, toggle and held glow). */
export const CREW_COLOR = "#5eead4"

/**
 * Who the crew list shows: the first two by rank, then (folded until opened)
 * everyone past them. Your own row is never hidden: past the first two it
 * stands in its place by itself until the rest open around it.
 */
function crewRows(ranked: CommunityMember[], userId: string) {
  const peek = ranked.slice(0, CREW_PEEK_COUNT)
  const beyond = ranked.slice(CREW_PEEK_COUNT)
  return {
    peek,
    beyond,
    /** Your rank is past the first two. */
    youBeyond: beyond.some((member) => member.id === userId),
    /** Someone besides you is past the first two, so there is a rest to open. */
    hasMore: beyond.some((member) => member.id !== userId),
  }
}

/** The crew section's header. Your summary sits in the grade hero above; your row in the list. */
export function HubTodayActivity({ crewOpen, onCrewOpenChange, ...props }: CrewFeedProps) {
  const model = useGradeHeroModel(props)
  if (!model || model.planning) return null
  const { viewingToday } = model
  const { hasMore } = crewRows(model.ranked, model.userId)
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 px-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <Users className="size-5 shrink-0" style={{ color: CREW_COLOR }} aria-hidden />
        <FeedAreaTitle color={CREW_COLOR}>{viewingToday ? "Today’s activity" : "Activity that day"}</FeedAreaTitle>
      </span>
      {hasMore && (
        <FeedMoreToggle
          open={crewOpen}
          onOpenChange={onCrewOpenChange}
          id={CREW_REST_ID}
          color={CREW_COLOR}
          title="Crew"
          label={`All ${model.members.length}`}
          shape="pill"
        />
      )}
    </div>
  )
}

/**
 * The crew's day, ranked, each member in the same card: the first two are
 * always there, your own row always stands in its place (highlighted, its day
 * folded until you open it), and "All" grows the list to everyone in place.
 */
export function HubCrewPeek({ crewOpen, ...props }: CrewFeedProps) {
  const model = useGradeHeroModel(props)
  /** The member whose month is open in their card (tap a name). */
  const [monthFor, setMonthFor] = useState<string | null>(null)
  /** Your own row's day is open (it starts folded: the grade hero shows it). */
  const [yourDayOpen, setYourDayOpen] = useState(false)
  const ownWearable = useOwnWearable(model?.userId ?? null, model?.me?.wearable)
  if (!model || model.planning) return null
  const { activeDate, results, ranked, userId, me, viewingToday, week, weightDates, today } = model
  const { community } = props
  const { peek, beyond, youBeyond, hasMore } = crewRows(ranked, userId)
  const card = (member: CommunityMember, index: number, key: string = member.id) => {
    const you = member.id === userId
    if (!community) return null
    return (
      <MemberActivityCard
        key={key}
        index={index}
        member={member}
        you={you}
        entry={community.days[activeDate]?.[member.id]}
        today={viewingToday}
        result={results?.[member.id]}
        week={week}
        days={community.days}
        weightDates={weightDates}
        suggestion={null}
        planEditor={null}
        expanded={false}
        dimmed={false}
        headerAction={
          you
            ? { label: yourDayOpen ? "Fold your day" : "Show your day", open: yourDayOpen }
            : {
                label: monthFor === member.id ? `Hide ${member.name}’s calendar` : `Show ${member.name}’s calendar`,
                open: monthFor === member.id,
                controls: `hub-member-month-${member.id}`,
              }
        }
        inlineMonth={you ? undefined : <HubMemberMonth member={member} community={community} today={today} />}
        // Your row reads your wearable as the grade hero does (its sync button lives there).
        wearableLine={you ? <OwnWearableLine wearable={ownWearable.line} /> : undefined}
        onToggleExpand={() =>
          you ? setYourDayOpen((open) => !open) : setMonthFor((current) => (current === member.id ? null : member.id))
        }
        compact
        weekGrades={week.map((day) => community.standings?.daily[day]?.[member.id]?.grade)}
      />
    )
  }
  const list = "grid grid-cols-1 gap-2 sm:grid-cols-2"
  return (
    <div>
      {/* Invites, and which community this is when you're in several. Folded otherwise. */}
      <CommunityBar className="pb-2" />
      {peek.length > 0 && <ul className={list}>{peek.map((member, index) => card(member, index))}</ul>}
      {youBeyond && hasMore && me && (
        // Your spot past the first two, by itself while the rest are folded. When "All" opens
        // them it folds away as your row arrives in its place among them. Kept mounted.
        <HubCollapse open={!crewOpen} className={crewOpen ? undefined : "mt-2"}>
          <ul aria-label="Your spot" inert={crewOpen} className={list}>
            {card(me, peek.length, "your-spot")}
          </ul>
        </HubCollapse>
      )}
      {beyond.length > 0 &&
        (hasMore ? (
          // Kept mounted: the list grows and shrinks, it never pops in.
          <HubCollapse open={crewOpen} className={crewOpen ? "mt-2" : undefined}>
            <ul id={CREW_REST_ID} aria-label="The rest of the crew" inert={!crewOpen} className={list}>
              {beyond.map((member, index) => card(member, index + peek.length))}
            </ul>
          </HubCollapse>
        ) : (
          // Only you are past the first two: your row, in its place.
          <ul className={cn(list, "mt-2")}>{beyond.map((member, index) => card(member, index + peek.length))}</ul>
        ))}
    </div>
  )
}

/** What gets you the next grade, weighed against your week: the pick, why, and one more option. */
function NextGradeRow({ suggestion }: { suggestion: GradeSuggestion }) {
  const label = gradeSuggestionLabel(suggestion)
  const family = gradeSuggestionFamily(suggestion)
  const Icon =
    family === "steps" ? Footprints : family === "cardio" ? Activity : family === "food" ? Flame : Dumbbell
  const alternative = suggestion.alternative ?? null
  return (
    <div className="mt-3 rounded-xl border border-dashed border-white/15 bg-black/15 px-3 py-2">
      <div
        className="flex items-center gap-2.5"
        aria-label={
          `Next grade: ${label} gets you grade ${suggestion.grade}` + (suggestion.reason ? `. ${suggestion.reason}` : "")
        }
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1 text-xs leading-snug text-foreground/85">
          <span className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Sparkles className="size-2.5" aria-hidden />
            Next grade
          </span>
          {label}
          {suggestion.reason && (
            <span className="mt-0.5 block text-[11px] text-muted-foreground">{suggestion.reason}</span>
          )}
        </p>
        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <GradeLetterBadge grade={suggestion.grade} className="size-7 rounded-lg" letterClassName="text-base" />
      </div>
      {alternative && (
        <p
          className="mt-2 flex items-center gap-1.5 border-t border-white/[0.06] pt-2 text-[11px] text-muted-foreground"
          aria-label={`Or ${gradeSuggestionLabel(alternative)}, grade ${alternative.grade}`}
        >
          <span className="min-w-0 truncate">or {gradeSuggestionLabel(alternative)}</span>
          <GradeLetterBadge grade={alternative.grade} />
        </p>
      )}
    </div>
  )
}

/** The grade as an instrument: letter in the middle, today's XP as the arc around it. */
function GradeEmblem({
  grade,
  fraction,
  color,
}: {
  grade: DailyGrade | null
  fraction: number
  color: string
}) {
  const gradientId = useId()
  const radius = 50
  const circumference = 2 * Math.PI * radius
  const filled = Math.min(1, Math.max(0, fraction))
  const rainbow = grade === "S"
  return (
    <div
      className="relative size-[6.5rem] shrink-0 sm:size-[7.5rem]"
      role="img"
      aria-label={grade ? `Grade ${grade}` : "No grade yet"}
    >
      <div
        aria-hidden
        className="absolute inset-[14%] rounded-full"
        style={{
          background: `radial-gradient(circle, color-mix(in srgb, ${color} 26%, transparent) 0%, transparent 70%)`,
        }}
      />
      <svg viewBox="0 0 120 120" className="relative size-full -rotate-90" aria-hidden>
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            {rainbow ? (
              <>
                <stop offset="0%" stopColor="#f43f5e" />
                <stop offset="25%" stopColor="#facc15" />
                <stop offset="50%" stopColor="#22c55e" />
                <stop offset="75%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#d946ef" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor={color} />
                <stop offset="100%" stopColor={color} stopOpacity="0.55" />
              </>
            )}
          </linearGradient>
        </defs>
        {Array.from({ length: 40 }, (_, i) => (
          <line
            key={i}
            x1="60"
            y1="2"
            x2="60"
            y2={i % 5 === 0 ? 6.5 : 4.5}
            stroke="oklch(0.6 0.02 250)"
            strokeWidth={i % 5 === 0 ? 1 : 0.6}
            opacity={i % 5 === 0 ? 0.5 : 0.25}
            transform={`rotate(${i * 9} 60 60)`}
          />
        ))}
        <circle cx="60" cy="60" r={radius} fill="none" stroke="oklch(1 0 0 / 7%)" strokeWidth="7" />
        {/* S: the rainbow runs round the ring, like the S badge's border (a
            full ring turns; a part-filled one cycles its colours in place so
            the gap stays where the XP ends). */}
        <g className={rainbow ? (filled >= 0.999 ? "grade-s-ring grade-s-ring--spin" : "grade-s-ring grade-s-ring--hue") : undefined}>
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - filled)}
            className="transition-[stroke-dashoffset] duration-[1100ms] ease-[var(--motion-ease)] motion-reduce:transition-none"
            style={{ filter: `drop-shadow(0 0 7px color-mix(in srgb, ${color} 60%, transparent))` }}
          />
        </g>
      </svg>
      <span className="absolute inset-0 grid place-items-center" aria-hidden>
        <span
          key={grade ?? "none"}
          className={cn(
            "ui-value-change font-kelly-slab text-[3.4rem] leading-none sm:text-[4rem]",
            !grade && "text-muted-foreground/40",
          )}
          style={
            !grade
              ? undefined
              : rainbow
                ? // White, like the S badge's letter: the ring carries the rainbow.
                  { color: "#fff", textShadow: "0 0 16px rgb(255 255 255 / 45%), 0 0 30px rgb(217 70 239 / 35%)" }
                : { color, textShadow: `0 0 22px color-mix(in srgb, ${color} 55%, transparent)` }
          }
        >
          {grade ?? "–"}
        </span>
      </span>
    </div>
  )
}
