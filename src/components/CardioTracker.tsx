"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, CalendarDays, Check, ChevronRight, HeartPulse, Pencil, Plus, X, Zap } from "lucide-react"
import { CardioHeartRateChart } from "@/components/cardio/CardioHeartRateChart"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  getDialogMotionOrigin,
  type DialogMotionOrigin,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { CARDIO_COLOR, CardioDetail, cardioHasMore } from "@/components/hub/HubWaterCardioDetails"
import { FeedAreaTitle, FeedMoreToggle, useFeedMore } from "@/components/hub/HubFeed"
import { HUB_MOTION_MS } from "@/components/hub/HubMotion"
import { RemoveEntryButton, removeLoggedEntry } from "@/components/hub/RemoveEntryButton"
import { TrackerFeedSection, TrackerTile, type TrackerFeedPlacement } from "@/components/WaterTracker"
import type { CardioSummary } from "@/lib/cardio-summary"
import { plannedCardioText } from "@/lib/cardio-plan"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import {
  CARDIO_ACTIVITIES,
  CARDIO_ACTIVITY_LABELS,
  cardioActivityLabel,
  cardioSessionAverageBpm,
  type CardioActivity,
} from "@/lib/cardio"
import type { CardioSessionHeartRate } from "@/lib/cardio-session-heart-rate"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import type { PlannedCardioRow } from "@/lib/cardio-plan"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { isFuturePlanDay } from "@/lib/workouts/plan-day"
import { cn, formatDisplayDate, parseLocalDate } from "@/lib/utils"

const DEFAULT_GOAL_MIN: number = TRACKING_TARGET_DEFAULTS.cardio
const QUICK_MINUTES = [15, 30, 45] as const
const DEFAULT_ACTIVITY: CardioActivity = "cycling"

interface CardioSession {
  id: string
  activityType: string
  displayName: string | null
  minutes: number
  calories: number | null
  distanceMeters: number | null
  avgHeartRate: number | null
  startTime: string
  endTime: string
  source: string | null
  heartRate?: CardioSessionHeartRate
}

interface CardioResponse {
  sessions: CardioSession[]
  totalMinutes: number
  goalMinutes: number
}

function formatMinutes(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function formatSessionTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
}

function LightningBolt({
  minutes,
  goal,
  compact = false,
  animateFill = false,
}: {
  minutes: number
  goal: number
  compact?: boolean
  animateFill?: boolean
}) {
  const percent = Math.min(100, Math.max(0, (minutes / Math.max(goal, 1)) * 100))

  return (
    <div
      className={cn(
        "cardio-bolt-scene",
        compact && "cardio-bolt-scene--compact",
        percent >= 100 && "cardio-bolt-scene--charged",
      )}
      aria-hidden
    >
      <div className="cardio-bolt-shadow" />
      <div className="cardio-bolt-shell">
        <div className="cardio-bolt-core">
          <div
            className={cn("cardio-bolt-charge", animateFill && "cardio-bolt-charge--enter")}
            style={{ height: `${percent}%` }}
          >
            <div className="cardio-bolt-surface" />
            <span className="cardio-spark cardio-spark--one" />
            <span className="cardio-spark cardio-spark--two" />
            <span className="cardio-spark cardio-spark--three" />
          </div>
          <div className="cardio-bolt-arc" />
          <div className="cardio-bolt-gloss" />
        </div>
      </div>
    </div>
  )
}

export function CardioTracker({ feed }: { feed?: TrackerFeedPlacement } = {}) {
  const { activeDate, isToday } = useActiveDate()
  const inFeed = feed != null
  const [summary, setSummary] = useState<CardioSummary | null>(null)
  const { user } = useUser()
  const [open, setOpen] = useState(false)
  const [sessions, setSessions] = useState<CardioSession[]>([])
  /** Cardio planned for this day (Community calendar / planner); counts only once logged. */
  const [planned, setPlanned] = useState<PlannedCardioRow | null>(null)
  const [totalMinutes, setTotalMinutes] = useState(0)
  const [goalMinutes, setGoalMinutes] = useState(DEFAULT_GOAL_MIN)
  const [goalInput, setGoalInput] = useState(String(DEFAULT_GOAL_MIN))
  const [editingGoal, setEditingGoal] = useState(false)
  const [goalBusy, setGoalBusy] = useState(false)
  const [activity, setActivity] = useState<CardioActivity>(DEFAULT_ACTIVITY)
  const [customMinutes, setCustomMinutes] = useState("")
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const sessionTriggerRef = useRef<HTMLButtonElement>(null)
  const [loggingMore, setLoggingMore] = useState(false)
  const triggerRef = useRef<HTMLElement>(null)
  const [motionOrigin, setMotionOrigin] = useState<DialogMotionOrigin>()

  const loadCardio = useCallback(async () => {
    if (!user?.id) {
      setSessions([])
      setPlanned(null)
      setTotalMinutes(0)
      setSelectedSessionId(null)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const [response, planResponse] = await Promise.all([
        apiFetch(`/api/cardio?date=${activeDate}`, { cache: "no-store" }),
        apiFetch(`/api/cardio-plans?from=${activeDate}&to=${activeDate}`, { cache: "no-store" }),
      ])
      const planData = (await planResponse.json().catch(() => ({}))) as {
        plans?: PlannedCardioRow[]
      }
      setPlanned(
        planResponse.ok && Array.isArray(planData.plans)
          ? (planData.plans.find((plan) => utcCalendarDayKeyFromIso(plan.date) === activeDate) ??
              null)
          : null,
      )
      if (inFeed) {
        // Four weeks of history for the feed card; fine for it to land after the day's list.
        void apiFetch(`/api/cardio/summary?date=${activeDate}`, { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : null))
          .then((body: CardioSummary | null) => {
            if (body && Array.isArray(body.week?.days)) setSummary(body)
          })
          .catch(() => {})
      }
      if (!response.ok) return
      const data = (await response.json()) as CardioResponse
      const nextSessions = Array.isArray(data.sessions) ? data.sessions : []
      setSessions(nextSessions)
      setTotalMinutes(Number.isFinite(data.totalMinutes) ? data.totalMinutes : 0)
      const nextGoal = Number.isFinite(data.goalMinutes) ? data.goalMinutes : DEFAULT_GOAL_MIN
      setGoalMinutes(nextGoal)
      setGoalInput(formatMinutes(nextGoal))
      setSelectedSessionId((current) => {
        return nextSessions.some((session) => session.id === current) ? current : null
      })
      if (nextSessions.length === 0) setLoggingMore(false)
    } finally {
      setLoading(false)
    }
  }, [activeDate, inFeed, user?.id])

  useEffect(() => {
    void loadCardio()
  }, [loadCardio])

  // Google Health pulls land outside this component; refresh on the same signal
  // the hub uses so an auto-synced ride shows up without a reload.
  useEffect(() => {
    function onLogSaved() {
      void loadCardio()
    }
    window.addEventListener("grid:log-saved", onLogSaved)
    return () => window.removeEventListener("grid:log-saved", onLogSaved)
  }, [loadCardio])

  const percent = Math.min(100, Math.round((totalMinutes / Math.max(goalMinutes, 1)) * 100))
  const remainingMinutes = Math.max(0, Math.round((goalMinutes - totalMinutes) * 10) / 10)
  const syncedCount = sessions.filter((session) => session.source).length
  const topActivity = useMemo(() => {
    if (sessions.length === 0) return null
    const byActivity = new Map<string, number>()
    for (const session of sessions) {
      byActivity.set(
        session.activityType,
        (byActivity.get(session.activityType) ?? 0) + session.minutes,
      )
    }
    return [...byActivity.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }, [sessions])
  const hasLoggedCardio = !loading && sessions.length > 0
  const selectedSession = sessions.find((session) => session.id === selectedSessionId)
  const validCustom = useMemo(() => {
    const amount = Number(customMinutes)
    return Number.isFinite(amount) && amount > 0 && amount <= 600
  }, [customMinutes])
  const validGoal = useMemo(() => {
    const amount = Number(goalInput)
    return Number.isFinite(amount) && amount >= 1 && amount <= 600
  }, [goalInput])

  async function addCardio(minutes: number) {
    if (busy || !user?.id) return
    setBusy(true)
    try {
      const response = await apiFetch("/api/cardio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: activeDate, minutes, activityType: activity }),
      })
      if (response.ok) {
        setCustomMinutes("")
        await loadCardio()
        window.dispatchEvent(new CustomEvent("grid:log-saved", { detail: { category: "cardio" } }))
      }
    } finally {
      setBusy(false)
    }
  }

  /** Log the planned cardio as a real session (server creates the entry, drops the plan). */
  async function completePlanned() {
    if (busy || !planned) return
    setBusy(true)
    try {
      const response = await apiFetch("/api/cardio-plans/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: planned.id }),
      })
      if (response.ok || response.status === 404) {
        await loadCardio()
        window.dispatchEvent(new CustomEvent("grid:log-saved", { detail: { category: "cardio" } }))
      }
    } finally {
      setBusy(false)
    }
  }

  /**
   * Takes back a session logged by accident. A synced one stays gone: the
   * server keeps a tombstone so the next Google Health pull does not bring it
   * back. The hub's refresh reloads this tracker too (see the listener above).
   */
  function removeSession(id: string, settleMs = 0) {
    return removeLoggedEntry(
      () => apiFetch(`/api/cardio?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
      { category: "cardio", settleMs },
    )
  }

  function submitCustom(event: React.FormEvent) {
    event.preventDefault()
    if (!validCustom) return
    void addCardio(Number(customMinutes))
  }

  async function saveGoal(event: React.FormEvent) {
    event.preventDefault()
    if (!validGoal || goalBusy || !user?.id) return

    setGoalBusy(true)
    try {
      const response = await apiFetch("/api/cardio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goalMinutes: Number(goalInput) }),
      })
      if (!response.ok) return
      const data = (await response.json()) as { goalMinutes: number }
      setGoalMinutes(data.goalMinutes)
      setGoalInput(formatMinutes(data.goalMinutes))
      setEditingGoal(false)
    } finally {
      setGoalBusy(false)
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) setMotionOrigin(getDialogMotionOrigin(triggerRef.current))
    setOpen(nextOpen)
    if (!nextOpen) {
      setSelectedSessionId(null)
      setEditingGoal(false)
      setLoggingMore(false)
      setGoalInput(formatMinutes(goalMinutes))
    }
  }

  // Third size, from the More toggle in the header (only when there is more).
  const more = useFeedMore("hub-more-cardio")
  const detailDate = summary?.week.days.at(-1)?.date ?? activeDate
  const hasMore = cardioHasMore(sessions, summary, detailDate)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <TrackerFeedSection
        feed={feed}
        label="Cardio"
        held={more.open && hasMore}
        accent={CARDIO_COLOR}
        detail={
          <CardioDetail
            sessions={sessions}
            totalMinutes={totalMinutes}
            goalMinutes={goalMinutes}
            plannedText={planned ? plannedCardioText(planned.minutes) : null}
            summary={summary}
            date={detailDate}
            isToday={isToday}
            more={more}
            onRemoveSession={(id) => removeSession(id, HUB_MOTION_MS)}
          />
        }
      >
      <TrackerTile
        inFeed={inFeed}
        tileRef={triggerRef}
        trigger={
          <button
            ref={triggerRef as React.Ref<HTMLButtonElement>}
            type="button"
            aria-label={`Open cardio tracker, ${formatMinutes(totalMinutes)} of ${formatMinutes(goalMinutes)} minutes`}
            className={
              inFeed
                ? "group ui-press relative flex w-full min-w-0 items-center gap-3 rounded-2xl px-1 py-1 text-left touch-manipulation hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40"
                : "group relative flex min-h-[5.5rem] w-full min-w-0 items-center max-[359px]:px-2.5 gap-1.5 overflow-hidden rounded-2xl border border-amber-200/[0.10] bg-amber-950/[0.09] px-2 text-left touch-manipulation transition-[border-color,background-color,transform] duration-300 hover:border-amber-200/20 hover:bg-amber-900/[0.13] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40 sm:min-h-[5.75rem] sm:gap-1.5 sm:px-3"
            }
          />
        }
      >
        <div
          className={cn("pointer-events-none absolute inset-0 opacity-35", inFeed && "hidden")}
          aria-hidden
          style={{
            backgroundImage:
              "linear-gradient(to right, rgb(254 240 138 / 6%) 1px, transparent 1px), linear-gradient(to bottom, rgb(254 240 138 / 5%) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
            maskImage: "linear-gradient(90deg, black, transparent 82%)",
          }}
        />
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 left-0 w-28 bg-[radial-gradient(circle_at_40%_50%,rgba(250,204,21,0.13),transparent_68%)]",
            inFeed && "w-24 opacity-70",
          )}
        />

        <div
          className={cn(
            "relative flex h-[4rem] shrink-0 items-center justify-center overflow-visible",
            inFeed ? "w-10" : "w-[2.35rem] max-[359px]:hidden sm:w-[2.8rem]",
          )}
        >
          <div className={cn(inFeed ? "scale-[0.52]" : "scale-[0.45] sm:scale-[0.54]")}>
            <LightningBolt minutes={totalMinutes} goal={goalMinutes} compact />
          </div>
        </div>

        <div className="relative min-w-0 flex-1 py-2">
          <div className="flex items-center justify-between gap-1">
            {inFeed ? (
              <FeedAreaTitle color={CARDIO_COLOR}>Cardio</FeedAreaTitle>
            ) : (
              <div className="flex min-w-0 items-center gap-1">
                <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300/75" aria-hidden />
                <p className="type-hud-label truncate tracking-[0.09em] text-amber-100/75">Cardio</p>
              </div>
            )}
            {inFeed ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {hasMore && <FeedMoreToggle {...more} color={CARDIO_COLOR} title="Cardio" shape="pill" />}
                <button
                  type="button"
                  onClick={() => handleOpenChange(true)}
                  aria-label="Log cardio"
                  className="ui-press grid size-8 shrink-0 place-items-center rounded-full border border-amber-200/20 bg-amber-400/[0.08] text-amber-200/85 transition-colors hover:bg-amber-400/[0.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-200/15 bg-amber-400/[0.07] text-amber-200/80 transition-[background-color,color,transform] duration-300 group-hover:scale-105 group-hover:bg-amber-400/[0.12] group-hover:text-amber-100 sm:h-6 sm:w-6">
                <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden />
              </div>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="shrink-0 text-lg font-bold tabular-nums tracking-tight text-foreground sm:text-xl">
              {loading ? "—" : formatMinutes(totalMinutes)}
            </span>
            <span className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground/65">
              / {formatMinutes(goalMinutes)} min
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-muted-foreground/45">
            {loading
              ? "Syncing"
              : totalMinutes >= goalMinutes
                ? "Charged"
                : totalMinutes > 0 && topActivity
                  ? `${cardioActivityLabel(topActivity)} · ${formatMinutes(remainingMinutes)}m left`
                  : `${formatMinutes(remainingMinutes)}m left`}
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 shadow-[0_0_10px_rgba(250,204,21,0.52)] transition-[width] duration-700 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      </TrackerTile>
      </TrackerFeedSection>

      <DialogContent
        showCloseButton={false}
        motionOrigin={motionOrigin}
        className={cn(
          "cardio-tracker-dialog min-h-0 p-0",
          hasLoggedCardio ? "sm:max-w-[34rem]" : "sm:max-w-[31rem]",
        )}
      >
        <DialogClose
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute right-2 top-2 z-20"
              aria-label="Close cardio tracker"
            />
          }
        >
          <X className="h-4 w-4" />
        </DialogClose>
        {selectedSession ? (
          <div className="space-y-5 px-5 pt-4 pb-5">
            <button
              autoFocus
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md py-1 text-sm text-amber-100/80 hover:text-amber-50"
              onClick={() => {
                setSelectedSessionId(null)
                requestAnimationFrame(() => sessionTriggerRef.current?.focus())
              }}
            >
              <ArrowLeft className="size-4" aria-hidden />
              All sessions
            </button>
            <DialogHeader className="text-left">
              <DialogTitle className="pr-5 font-heading text-2xl font-semibold tracking-tight">
                {selectedSession.displayName || cardioActivityLabel(selectedSession.activityType)}
              </DialogTitle>
              <DialogDescription>
                {formatDisplayDate(selectedSession.source
                  ? new Date(selectedSession.startTime)
                  : parseLocalDate(activeDate))} · {formatSessionTime(selectedSession.startTime)} ·{" "}
                {formatMinutes(selectedSession.minutes)} min
              </DialogDescription>
            </DialogHeader>
            {selectedSession.heartRate ? (
              <CardioHeartRateChart
                key={selectedSession.id}
                heartRate={selectedSession.heartRate}
                startTime={selectedSession.startTime}
                endTime={selectedSession.endTime}
              />
            ) : null}
          </div>
        ) : (
          <DialogHeader
            data-dialog-motion-part="header"
            className="relative z-10 px-5 pt-5 text-left"
          >
            <div className="flex items-center gap-2 text-amber-200/80">
              <Zap className="h-4 w-4" aria-hidden />
              <span className="type-hud-label text-amber-100/70">Conditioning</span>
            </div>
            <DialogTitle className="font-heading text-2xl font-semibold tracking-tight">
              Cardio tracker
            </DialogTitle>
            <DialogDescription>
              {formatDisplayDate(parseLocalDate(activeDate))} ·{" "}
              {syncedCount > 0
                ? `${syncedCount} session${syncedCount === 1 ? "" : "s"} auto-synced`
                : "Auto-syncs from Google Health"}
            </DialogDescription>
          </DialogHeader>
        )}

        <div className={cn(
          "relative z-10 grid gap-5 px-5 pb-5 sm:grid-cols-[0.9fr_1.1fr] sm:items-center",
          selectedSession && "hidden",
        )}>
          <div
            data-dialog-motion-part="primary"
            className="relative flex min-h-[17rem] items-center justify-center overflow-hidden rounded-[1.75rem] border border-amber-200/[0.10] bg-amber-950/20"
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(250,204,21,0.14),transparent_54%)]" />
            <LightningBolt minutes={totalMinutes} goal={goalMinutes} animateFill />
          </div>

          <div className="space-y-4">
            <div data-dialog-motion-part="content">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="type-hud-micro text-amber-100/55">Today</p>
                  <p
                    key={`${totalMinutes}-${goalMinutes}`}
                    className="cardio-value-change mt-1 text-4xl font-bold tabular-nums tracking-tight text-foreground"
                    aria-live="polite"
                  >
                    {formatMinutes(totalMinutes)}
                    <span className="ml-1 text-sm font-medium text-muted-foreground">min</span>
                  </p>
                </div>
                <p className="pb-1 text-right text-xs tabular-nums text-muted-foreground">
                  {totalMinutes >= goalMinutes
                    ? "Fully charged"
                    : `${formatMinutes(remainingMinutes)} min left`}
                </p>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="cardio-dialog-progress h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 shadow-[0_0_12px_rgba(250,204,21,0.55)] transition-[width] duration-700 ease-out"
                  style={{ width: `${percent}%` }}
                />
              </div>
              {planned ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-teal-300/[0.16] bg-teal-300/[0.05] px-3 py-2">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-teal-300/80" aria-hidden />
                  <span className="min-w-0 flex-1 text-xs">
                    <span className="type-hud-micro mr-1.5 text-teal-200/70">Planned</span>
                    <span className="font-semibold tabular-nums">{planned.minutes} min cardio</span>
                  </span>
                  {isFuturePlanDay(activeDate) ? null : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || !user}
                      onClick={() => void completePlanned()}
                      className="h-8 rounded-lg bg-teal-300/90 px-2.5 text-[11px] font-semibold text-teal-950 hover:bg-teal-200"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      Log it
                    </Button>
                  )}
                </div>
              ) : null}
              {editingGoal ? (
                <form
                  onSubmit={saveGoal}
                  className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200/[0.10] bg-amber-400/[0.04] p-2"
                >
                  <label className="min-w-0 flex-1">
                    <span className="type-hud-micro block text-amber-100/50">Daily goal</span>
                    <span className="relative mt-1 block">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="600"
                        step="1"
                        value={goalInput}
                        onChange={(event) => setGoalInput(event.target.value)}
                        autoFocus
                        className="h-9 w-full rounded-lg border border-white/[0.09] bg-black/15 px-3 pr-11 text-sm font-semibold tabular-nums outline-none focus:border-amber-300/35"
                        aria-label="Daily cardio goal in minutes"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                        MIN
                      </span>
                    </span>
                  </label>
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!validGoal || goalBusy}
                    className="mt-4 h-9 w-9 shrink-0 rounded-lg bg-amber-400 text-amber-950 hover:bg-amber-300"
                    aria-label="Save daily cardio goal"
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingGoal(true)}
                  disabled={!user}
                  className="mt-3 flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left transition-colors hover:border-amber-200/[0.14] hover:bg-amber-400/[0.04] disabled:opacity-50"
                >
                  <span className="type-hud-micro text-muted-foreground/60">Daily goal</span>
                  <span className="flex items-center gap-2 text-xs font-semibold tabular-nums text-amber-100/80">
                    {formatMinutes(goalMinutes)} min
                    <Pencil className="h-3 w-3 text-amber-200/50" aria-hidden />
                  </span>
                </button>
              )}
            </div>

            {!hasLoggedCardio || loggingMore ? (
              <>
                <div data-dialog-motion-part="controls" className="space-y-2">
                  <div
                    role="radiogroup"
                    aria-label="Cardio activity"
                    className="grid grid-cols-4 gap-1.5"
                  >
                    {CARDIO_ACTIVITIES.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={activity === option}
                        onClick={() => setActivity(option)}
                        className={cn(
                          "rounded-lg border px-1 py-1.5 text-[10px] font-medium leading-tight transition-colors",
                          activity === option
                            ? "border-amber-300/30 bg-amber-400/[0.12] text-amber-50"
                            : "border-white/[0.07] bg-white/[0.02] text-muted-foreground hover:bg-amber-400/[0.06]",
                        )}
                      >
                        {CARDIO_ACTIVITY_LABELS[option]}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {QUICK_MINUTES.map((amount) => (
                      <Button
                        key={amount}
                        type="button"
                        variant="outline"
                        disabled={busy || !user}
                        onClick={() => void addCardio(amount)}
                        className="h-12 rounded-xl border-amber-200/[0.12] bg-amber-400/[0.04] text-amber-50 transition-[background-color,border-color,scale] active:scale-[0.96] hover:bg-amber-400/[0.10]"
                      >
                        <span className="flex flex-col items-center leading-none">
                          <span className="font-semibold">+{amount} min</span>
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>

                <form
                  data-dialog-motion-part="actions"
                  onSubmit={submitCustom}
                  className="flex gap-2"
                >
                  <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Custom cardio duration in minutes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="600"
                      step="1"
                      value={customMinutes}
                      onChange={(event) => setCustomMinutes(event.target.value)}
                      placeholder="Custom min"
                      className="h-11 w-full rounded-xl border border-white/[0.09] bg-black/15 px-3 pr-11 text-sm tabular-nums outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-amber-300/35"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                      MIN
                    </span>
                  </label>
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!validCustom || busy || !user}
                    className="h-11 w-11 shrink-0 rounded-xl bg-amber-400 text-amber-950 hover:bg-amber-300"
                    aria-label="Log custom cardio duration"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </form>
                {hasLoggedCardio ? (
                  <button
                    type="button"
                    onClick={() => setLoggingMore(false)}
                    className="w-full text-center text-[11px] text-amber-100/55 hover:text-amber-100/80"
                  >
                    Done logging
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {hasLoggedCardio && !loggingMore && !selectedSession ? (
          <div className="relative z-10 px-5 pb-4">
            <button
              type="button"
              onClick={() => setLoggingMore(true)}
              className="w-full rounded-xl border border-dashed border-amber-200/15 py-2 text-[11px] font-medium text-amber-100/65 transition-colors hover:border-amber-200/25 hover:bg-amber-400/[0.04] hover:text-amber-50"
            >
              Log another session
            </button>
          </div>
        ) : null}

        <div className={cn(
          "relative z-10 max-h-40 overflow-y-auto border-t border-white/[0.06] px-5 py-3",
          selectedSession && "hidden",
        )}>
          {sessions.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground/55">
              No cardio yet — rides and runs land here automatically once Google Health syncs.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      sessionTriggerRef.current = event.currentTarget
                      setSelectedSessionId(session.id)
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded py-1 text-left hover:text-amber-100"
                  >
                    <Zap className="size-3.5 shrink-0 text-amber-300/60" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-xs">
                      {session.displayName || cardioActivityLabel(session.activityType)}
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
                      {formatSessionTime(session.startTime)}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-amber-100/85">
                      {formatMinutes(session.minutes)}m
                    </span>
                    {cardioSessionAverageBpm(session) != null ? (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold tabular-nums text-rose-200/80"
                        aria-label={`Average heart rate ${cardioSessionAverageBpm(session)} bpm`}
                      >
                        <HeartPulse className="size-3 text-rose-300/80" aria-hidden />
                        {cardioSessionAverageBpm(session)}
                      </span>
                    ) : null}
                    {session.source ? (
                      <span className="type-hud-micro shrink-0 text-amber-200/50">Synced</span>
                    ) : null}
                    <ChevronRight className="size-3.5 shrink-0 text-amber-200/60" aria-hidden />
                  </button>
                  <RemoveEntryButton
                    what={`${session.displayName || cardioActivityLabel(session.activityType)}, ${formatMinutes(session.minutes)} minutes at ${formatSessionTime(session.startTime)}`}
                    onRemove={() => removeSession(session.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
