"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { addMonths, eachDayOfInterval, endOfMonth, format, startOfMonth } from "date-fns"
import {
  Activity,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Footprints,
  Moon,
  Scale,
  Trophy,
} from "lucide-react"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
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
} from "@/lib/community"
import { COMMUNITY_START, type DailyTier } from "@/lib/grid-progress"
import { stepsDayKey, stepsDayKeysEndingAt } from "@/lib/steps-day"
import { cn, formatDate, parseLocalDate } from "@/lib/utils"

const markers = [
  { label: "Training", color: "bg-amber-300" },
  { label: "Cardio", color: "bg-teal-300" },
  { label: "Steps", color: "bg-sky-300" },
  { label: "Sleep", color: "bg-indigo-300" },
  { label: "Weigh-in", color: "bg-violet-300" },
]
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function calendarMarkers(entries: CommunityActivity[]) {
  return [
    entries.some((e) => e.training.length > 0),
    entries.some((e) => e.cardio.length > 0),
    entries.some((e) => e.steps != null),
    entries.some((e) => e.sleepHours != null),
    entries.some((e) => e.weights.length > 0),
  ]
}

function DayLog({
  member,
  entry,
  today,
}: {
  member: CommunityMember
  entry?: CommunityActivity
  today: boolean
}) {
  const wearable = member.wearable
  return (
    <li className="space-y-2 border-t border-white/10 py-3">
      <div className="flex items-center gap-2">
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
      </div>
      <ul className="space-y-1.5 text-sm text-foreground/85">
        {entry?.training.map((w, i) => (
          <li key={i} className="flex items-start gap-2">
            <Dumbbell className="mt-0.5 size-4 shrink-0 text-amber-300" />
            <span>
              {w.name}
              {w.planned ? " · Planned" : ""}
              {w.minutes != null ? " · " + w.minutes + " min" : ""}
            </span>
          </li>
        ))}
        {entry?.cardio.map((c, i) => (
          <li key={i} className="flex items-start gap-2">
            <Activity className="mt-0.5 size-4 shrink-0 text-teal-300" />
            <span>
              {c.name} · {Math.round(c.minutes)} min
              {c.miles != null ? " · " + Number(c.miles.toFixed(2)) + " mi" : ""}
            </span>
          </li>
        ))}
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
        {entry?.weights.map((w, i) => (
          <li key={i} className="flex items-center gap-2">
            <Scale className="size-4 text-violet-300" />
            {w.value} {w.unit}
          </li>
        ))}
      </ul>
    </li>
  )
}

function DailyPerformance({
  members,
  results,
  userId,
}: {
  members: CommunityMember[]
  results: Record<string, { rank: number; tier: DailyTier }>
  userId: string
}) {
  const ranked = members.filter((member) => results[member.id])
  return (
    <details className="group mt-4 rounded-xl border border-white/10 bg-background/40">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Activity className="size-4 shrink-0 text-teal-300" aria-hidden />
        <span className="flex-1">Daily performance</span>
        {results[userId] && (
          <span className="text-xs text-muted-foreground">Your tier · {results[userId].tier}</span>
        )}
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-3 border-t border-white/10 px-3 pb-3 pt-3 text-xs leading-relaxed text-muted-foreground">
        <p>
          Daily tiers go from F to S+. Workouts, steps, cardio, and sticking close to your calorie
          target count the most. Sleep, hydration, habits, and journaling can also help.
        </p>
        <p>
          With default targets, 12,000 steps, a completed workout, 30 minutes of cardio, and
          calories within 5% of budget can earn S+.
        </p>
        <p>
          Syncing a wearable counts toward your tier. Logging something yourself unlocks full XP and
          keeps your streak going.
        </p>
        <p>
          Rank is your place for this date. Members in the same tier can still rank differently
          based on their underlying scores.
        </p>
        {ranked.length > 0 ? (
          <ol
            aria-label="Daily ranks and tiers"
            className="divide-y divide-white/10 border-t border-white/10"
          >
            {ranked.map((member) => {
              const result = results[member.id]
              return (
                <li key={member.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="w-8 shrink-0 tabular-nums">#{result.rank}</span>
                  <span className="min-w-0 flex-1 break-words text-foreground">{member.name}</span>
                  <span
                    className="shrink-0 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-semibold text-primary"
                    aria-label={`Tier ${result.tier}`}
                  >
                    {result.tier}
                  </span>
                </li>
              )
            })}
          </ol>
        ) : (
          <p>No ranked activity for this selection yet.</p>
        )}
      </div>
    </details>
  )
}

function AllTimeLeaderboard({
  standings,
  members,
  userId,
}: {
  standings: CommunityStandings
  members: CommunityMember[]
  userId: string
}) {
  const ranked = [...members].sort(
    (a, b) =>
      (standings.accountRanks[a.id] ?? Infinity) - (standings.accountRanks[b.id] ?? Infinity),
  )
  const rankColumns =
    "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[3rem_minmax(0,1fr)_7rem] sm:gap-4"
  return (
    <section aria-labelledby="community-leaderboard-title">
      <header className="mb-3">
        <h3 id="community-leaderboard-title" className="font-kelly-slab text-2xl">
          All-time leaderboard
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          XP earned since {format(parseLocalDate(COMMUNITY_START), "MMM d, yyyy")}
        </p>
      </header>
      <div
        className={cn(
          rankColumns,
          "border-b border-white/15 px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground",
        )}
        aria-hidden
      >
        <span className="text-center">Rank</span>
        <span>Member</span>
        <span className="text-right">Total XP</span>
      </div>
      <ol className="divide-y divide-white/10">
        {ranked.map((member) => {
          const rank = standings.accountRanks[member.id]
          const isYou = member.id === userId
          return (
            <li
              key={member.id}
              className={cn(
                rankColumns,
                "min-h-14 px-1 py-2.5 text-sm",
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
                {(standings.accountXp[member.id] ?? 0).toLocaleString()}{" "}
                <span className="text-[10px] font-medium text-muted-foreground">XP</span>
              </p>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function TrainingWeek({
  members,
  days,
  selected,
}: {
  members: CommunityMember[]
  days: CommunityMonth["days"]
  selected: string
}) {
  const week = stepsDayKeysEndingAt(selected, 7)
  const dates = Object.keys(days)
    .filter((day) => day <= selected)
    .sort()
    .reverse()
  return (
    <section className="glass-panel p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Weekly check-ins</h2>
      <p className="mb-4 mt-1 text-xs text-muted-foreground">
        Training and cardio days · {format(parseLocalDate(week[0]), "MMM d")} –{" "}
        {format(parseLocalDate(selected), "MMM d")}
      </p>
      <ul className="divide-y divide-white/10">
        {members.map((member) => {
          const entries = week.map((day) => days[day]?.[member.id])
          const sessions = entries.map((e) => e?.training.filter((t) => !t.planned).length ?? 0)
          const trained = entries.map((e, i) => sessions[i] > 0 || Boolean(e?.cardio.length))
          const trainingDays = trained.filter(Boolean).length
          const workoutCount = sessions.reduce((total, count) => total + count, 0)
          const cardioMin = Math.round(
            entries.reduce(
              (sum, e) => sum + (e?.cardio.reduce((n, c) => n + c.minutes, 0) ?? 0),
              0,
            ),
          )
          const latestDay = dates.find((day) => days[day][member.id]?.weights.length)
          const weight = latestDay
            ? days[latestDay][member.id].weights.at(-1)
            : member.previousWeight
          return (
            <li
              key={member.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(8rem,auto)]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserProfileAvatar user={member} noPhotoStyle="color" size="sm" />
                <div className="min-w-0">
                  <h3 className="break-words font-medium">{member.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {workoutCount} {workoutCount === 1 ? "workout" : "workouts"} · {cardioMin} min
                    cardio
                  </p>
                </div>
              </div>
              <div className="order-3 col-span-2 sm:order-none sm:col-span-1">
                <div className="flex gap-1" aria-label={trainingDays + " training days out of 7"}>
                  {week.map((day, i) => (
                    <span
                      key={day}
                      title={day + (trained[i] ? " · Trained" : " · No training logged")}
                      className={cn(
                        "grid size-6 place-items-center rounded text-[10px]",
                        trained[i]
                          ? "bg-teal-300/20 font-bold text-teal-200"
                          : "bg-white/5 text-muted-foreground",
                      )}
                    >
                      {format(parseLocalDate(day), "EEEEE")}
                    </span>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {trainingDays} of 7 training days
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-muted-foreground">Latest weigh-in</p>
                {weight ? (
                  <>
                    <p className="font-semibold tabular-nums">
                      {weight.value} {weight.unit}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {format(parseLocalDate(weight.date), "MMM d, yyyy")}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No weigh-in yet</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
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
  checkInRef,
}: {
  month: string
  userId: string
  view: "calendar" | "leaderboard"
  setView: (view: "calendar" | "leaderboard") => void
  memberId: string
  setMemberId: (id: string) => void
  checkInRef: (heading: HTMLHeadingElement | null) => void
}) {
  const { activeDate, setActiveDate, goToday } = useActiveDate()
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

  const selected = parseLocalDate(activeDate)
  const first = startOfMonth(selected)
  const dates = eachDayOfInterval({ start: first, end: endOfMonth(first) })
  const members = data?.members.filter((m) => !memberId || memberId === m.id) ?? []
  const today = stepsDayKey()
  const results = data?.standings?.daily[activeDate]
  const dayMembers = (
    activeDate === today
      ? [...members]
      : members.filter((m) => results?.[m.id] || data?.days[activeDate]?.[m.id])
  ).sort((a, b) => (results?.[a.id]?.rank ?? Infinity) - (results?.[b.id]?.rank ?? Infinity))
  const marks = data?.records.filter((mark) => !memberId || mark.userId === memberId) ?? []
  const names = new Map(members.map((m) => [m.id, m.name]))
  const changeMonth = (n: number) => setActiveDate(formatDate(addMonths(first, n)))
  const scrollBody = useRef<HTMLDivElement>(null)
  function changeView(next: typeof view) {
    if (next === view) return
    if (scrollBody.current) scrollBody.current.scrollTop = 0
    setView(next)
  }
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/10 pb-3">
        <h2 className="font-kelly-slab text-xl sm:text-2xl">Community</h2>
        <div
          role="group"
          aria-label="Community view"
          className="flex gap-1 rounded-xl border border-white/10 bg-background/70 p-1"
        >
          <Button
            size="sm"
            variant={view === "calendar" ? "glass" : "ghost"}
            aria-pressed={view === "calendar"}
            onClick={() => changeView("calendar")}
            className="max-[360px]:gap-1 max-[360px]:px-2"
          >
            <CalendarDays aria-hidden /> Calendar
          </Button>
          <Button
            size="sm"
            variant={view === "leaderboard" ? "glass" : "ghost"}
            aria-pressed={view === "leaderboard"}
            onClick={() => changeView("leaderboard")}
            className="max-[360px]:gap-1 max-[360px]:px-2"
          >
            <Trophy aria-hidden /> Leaderboard
          </Button>
        </div>
      </div>
      <div
        ref={scrollBody}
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
              <AllTimeLeaderboard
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
            <section className="glass-panel overflow-hidden lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(15rem,1fr)]">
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
                    const flags = calendarMarkers(
                      memberId
                        ? entries[memberId]
                          ? [entries[memberId]]
                          : []
                        : Object.values(entries),
                    )
                    const types = markers.filter((_, i) => flags[i])
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={day === activeDate}
                        aria-current={day === today ? "date" : undefined}
                        aria-label={[
                          format(date, "MMMM d, yyyy"),
                          ...types.map((t) => t.label),
                        ].join(", ")}
                        onClick={() => setActiveDate(day)}
                        className={cn(
                          "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:min-h-14",
                          day === activeDate
                            ? "border-primary/60 bg-primary/15 text-primary"
                            : "border-transparent bg-white/[0.035] hover:bg-white/10",
                          day === today &&
                            "font-bold underline decoration-primary/65 underline-offset-2",
                        )}
                      >
                        {date.getDate()}
                        <span className="flex h-1 items-center gap-0.5" aria-hidden>
                          {types.map((t) => (
                            <span key={t.label} className={cn("size-1 rounded-full", t.color)} />
                          ))}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {markers.map((m) => (
                    <span key={m.label} className="flex items-center gap-1.5">
                      <i className={cn("size-1.5 rounded-full", m.color)} />
                      {m.label}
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
              <div className="min-w-0 border-t border-white/10 bg-white/[0.02] p-4 sm:p-6 lg:border-l lg:border-t-0">
                <h3
                  ref={checkInRef}
                  tabIndex={-1}
                  className="mb-3 scroll-mt-2 text-lg font-semibold"
                >
                  Daily check-in{" "}
                  <span className="block text-sm font-normal text-muted-foreground">
                    {format(selected, "EEEE, MMM d")}
                  </span>
                </h3>
                {data ? (
                  dayMembers.length ? (
                    <ul>
                      {dayMembers.map((m) => (
                        <DayLog
                          key={m.id}
                          member={m}
                          entry={data.days[activeDate]?.[m.id]}
                          today={activeDate === today}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No activity logged on this day.</p>
                  )
                ) : (
                  <p role="status" className="text-sm text-muted-foreground">
                    {error ? "Activity unavailable." : "Loading activity…"}
                  </p>
                )}
                {results && (
                  <DailyPerformance
                    key={activeDate}
                    members={dayMembers}
                    results={results}
                    userId={userId}
                  />
                )}
              </div>
            </section>
            {data && (
              <>
                <TrainingWeek days={data.days} members={members} selected={activeDate} />
                <section className="glass-panel p-4 sm:p-6">
                  <div className="mb-3 flex items-center gap-2">
                    <Trophy className="size-5 text-amber-300" />
                    <h2 className="text-lg font-semibold">Personal records</h2>
                  </div>
                  <p className="mb-3 text-xs text-muted-foreground">
                    First marks and new best sets in {format(first, "MMMM yyyy")}.
                  </p>
                  {marks.length ? (
                    <ul className="divide-y divide-white/10">
                      {marks.map((r, i) => (
                        <li
                          key={i}
                          className="flex flex-wrap items-center justify-between gap-2 py-3"
                        >
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold">
                              {r.exercise}
                              {r.machine && " · " + r.machine}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {names.get(r.userId)} · {format(parseLocalDate(r.day), "MMM d")}
                            </p>
                          </div>
                          <div className="text-right">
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
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}

export function CommunityPanel({ focusCheckIn = false }: { focusCheckIn?: boolean }) {
  const { user } = useUser()
  const { activeDate } = useActiveDate()
  const [memberId, setMemberId] = useState("")
  const [view, setView] = useState<"calendar" | "leaderboard">("calendar")
  const focusedCheckIn = useRef(false)
  const checkInRef = useCallback(
    (heading: HTMLHeadingElement | null) => {
      if (!heading || !focusCheckIn || focusedCheckIn.current) return
      focusedCheckIn.current = true
      heading.scrollIntoView({ block: "start", behavior: "instant" })
      heading.focus({ preventScroll: true })
    },
    [focusCheckIn],
  )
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
          checkInRef={checkInRef}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Choose a profile to view Community.</p>
      )}
    </div>
  )
}
