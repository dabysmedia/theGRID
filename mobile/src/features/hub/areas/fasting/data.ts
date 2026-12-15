/**
 * The Fasting area's data: the plan and the last weeks of fasts
 * (`/api/fasting`), the schedule run forward to the present between loads
 * (src/lib/fasting-cycle.ts), and the writes. Every write shows at once and is
 * then replaced by the server's answer, which is the whole state; a write that
 * fails puts things back and says why.
 *
 * The area runs on a coarse clock: it is re-read every minute, at the moment
 * the schedule turns over (the goal, the window's close; the countdown reaches
 * zero and the area turns with it), and when the app comes back to the
 * foreground. Only the countdown itself ticks every second (Countdown.tsx).
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { AppState } from "react-native"

import {
  DEFAULT_FASTING_PLAN,
  eatHoursFor,
  fastingView,
  latestFast,
  nextTurnAt,
  withSchedule,
  type FastRecord,
  type FastingPlanState,
} from "@/lib/fasting-cycle"

import { apiSend, useApi } from "~/data/query"
import { REMOVE_SETTLE_MS, useRemoveEntry } from "~/features/hub/RemoveEntryButton"
import { useSession } from "~/session/SessionContext"
import { haptic } from "~/ui/haptics"

const PATH = "/api/fasting"
/** A turn further off than this is left to the minute ticks; timers stay short. */
const TURN_TIMER_MAX_MS = 6 * 3_600_000

type FastJson = { id: string; startedAt: string; endedAt: string | null; goalHours: number; extended: boolean }

export interface FastingPayload {
  plan: { fastHours: number; eatHours: number; running: boolean }
  /** Newest first. */
  fasts: FastJson[]
  now?: string
}

const toRecord = (fast: FastJson): FastRecord => ({
  id: fast.id,
  startedAt: Date.parse(fast.startedAt),
  endedAt: fast.endedAt ? Date.parse(fast.endedAt) : null,
  goalHours: fast.goalHours,
  extended: fast.extended,
})

const toJson = (fast: FastRecord): FastJson => ({
  ...fast,
  startedAt: new Date(fast.startedAt).toISOString(),
  endedAt: fast.endedAt != null ? new Date(fast.endedAt).toISOString() : null,
})

const planOf = (data: FastingPayload | undefined): FastingPlanState =>
  data ? { fastHours: data.plan.fastHours, running: data.plan.running } : DEFAULT_FASTING_PLAN

const newestFirst = (fasts: FastRecord[]) => [...fasts].sort((a, b) => b.startedAt - a.startedAt)

type Change = (fasts: FastRecord[], plan: FastingPlanState, now: number) => { fasts: FastRecord[]; plan: FastingPlanState }

/** What a write will leave, shown until the server answers: the schedule run to now, then the change. */
function predict(data: FastingPayload, change: Change): FastingPayload {
  const now = Date.now()
  const base = withSchedule(planOf(data), data.fasts.map(toRecord), now)
  const next = change(base.fasts, base.plan, now)
  return {
    plan: { fastHours: next.plan.fastHours, eatHours: eatHoursFor(next.plan.fastHours), running: next.plan.running },
    fasts: newestFirst(next.fasts).map(toJson),
    now: data.now,
  }
}

/** The latest fast changed by `edit`, the rest as they were. */
const withLatest = (fasts: FastRecord[], edit: (fast: FastRecord) => FastRecord) => {
  const latest = latestFast(fasts)
  return fasts.map((fast) => (fast === latest ? edit(fast) : fast))
}

export function useFasting() {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const client = useQueryClient()
  const key = useMemo(() => ["api", userId, PATH], [userId])
  const query = useApi<FastingPayload>(PATH)
  const removeEntry = useRemoveEntry()
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [writes, setWrites] = useState(0)

  const data = query.data
  const stored = useMemo(() => (data?.fasts ?? []).map(toRecord), [data])
  const storedPlan = useMemo(() => planOf(data), [data])
  const scheduled = useMemo(() => withSchedule(storedPlan, stored, now), [storedPlan, stored, now])
  const view = useMemo(() => fastingView(storedPlan, stored, now), [storedPlan, stored, now])
  const fasts = useMemo(() => newestFirst(scheduled.fasts), [scheduled])

  // The figures that read the time move on every minute.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  // Back in the foreground: the time has moved on.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active") setNow(Date.now())
    })
    return () => subscription.remove()
  }, [])

  // The countdown reaches zero: the fast is done and the window opens (or the window closes and the
  // next fast begins), right on the second, with a tap of feedback.
  const turnAt = nextTurnAt(view)
  useEffect(() => {
    if (turnAt == null) return
    const wait = turnAt - Date.now()
    if (wait > TURN_TIMER_MAX_MS) return
    const timer = setTimeout(
      () => {
        setNow(Date.now())
        haptic("success")
      },
      Math.max(0, wait) + 150,
    )
    return () => clearTimeout(timer)
  }, [turnAt])

  // The schedule turned over since the last load: have the server write it down too.
  const shownLatest = latestFast(scheduled.fasts)
  const behind = scheduled.advanced ? `${shownLatest?.id}:${shownLatest?.endedAt}:${scheduled.plan.running}` : ""
  const refetch = query.refetch
  useEffect(() => {
    if (behind && writes === 0) void refetch()
  }, [behind, writes, refetch])

  const write = useCallback(
    async (change: Change, send: () => Promise<FastingPayload>, failText: string): Promise<boolean> => {
      setError(null)
      const before = client.getQueryData<FastingPayload>(key)
      if (before) client.setQueryData(key, predict(before, change))
      setNow(Date.now())
      setWrites((count) => count + 1)
      try {
        client.setQueryData(key, await send())
        setNow(Date.now())
        return true
      } catch (cause) {
        if (before) client.setQueryData(key, before)
        setError(cause instanceof Error && cause.message ? cause.message : failText)
        haptic("error")
        void refetch()
        return false
      } finally {
        setWrites((count) => count - 1)
      }
    },
    [client, key, refetch],
  )

  /** Start a fast now, or at the time given (done eating a while ago). */
  const start = useCallback(
    (startedAt?: number) => {
      haptic("medium")
      return write(
        (list, plan, at) => ({
          fasts: [
            ...list,
            { id: `pending-${startedAt ?? at}`, startedAt: startedAt ?? at, endedAt: null, goalHours: plan.fastHours, extended: false },
          ],
          plan: { ...plan, running: true },
        }),
        () => apiSend<FastingPayload>("POST", PATH, { action: "start", startedAt }),
        "Could not start the fast.",
      )
    },
    [write],
  )

  /** End the fast under way, now or at the time given: its eating window opens. */
  const end = useCallback(
    (endedAt?: number) => {
      haptic("success")
      return write(
        (list, plan, at) => ({
          fasts: withLatest(list, (fast) => (fast.endedAt == null ? { ...fast, endedAt: endedAt ?? at } : fast)),
          plan,
        }),
        () => apiSend<FastingPayload>("POST", PATH, { action: "end", endedAt }),
        "Could not end the fast.",
      )
    },
    [write],
  )

  /** Still fasting: the last fast goes on past its goal until it is ended. */
  const resume = useCallback(
    () =>
      write(
        (list, plan) => ({
          fasts: withLatest(list, (fast) => ({ ...fast, endedAt: null, extended: true })),
          plan: { ...plan, running: true },
        }),
        () => apiSend<FastingPayload>("POST", PATH, { action: "resume" }),
        "Could not keep the fast going.",
      ),
    [write],
  )

  /** Stop the schedule: a fast under way ends now, and none starts after. */
  const stop = useCallback(
    () =>
      write(
        (list, plan, at) => ({
          fasts: withLatest(list, (fast) => (fast.endedAt == null ? { ...fast, endedAt: at } : fast)),
          plan: { ...plan, running: false },
        }),
        () => apiSend<FastingPayload>("POST", PATH, { action: "stop" }),
        "Could not stop fasting.",
      ),
    [write],
  )

  /** A new ratio; a fast under way takes the new goal at once. */
  const setRatio = useCallback(
    (fastHours: number) =>
      write(
        (list, plan) => ({
          fasts: withLatest(list, (fast) => (fast.endedAt == null ? { ...fast, goalHours: fastHours } : fast)),
          plan: { ...plan, fastHours },
        }),
        () => apiSend<FastingPayload>("PUT", PATH, { fastHours }),
        "Could not change the ratio.",
      ),
    [write],
  )

  /** Move a fast's start, or a finished fast's end. */
  const edit = useCallback(
    (id: string, times: { startedAt?: number; endedAt?: number }) =>
      write(
        (list, plan) => ({
          fasts: list.map((fast) =>
            fast.id === id
              ? {
                  ...fast,
                  startedAt: times.startedAt ?? fast.startedAt,
                  endedAt: fast.endedAt == null ? null : (times.endedAt ?? fast.endedAt),
                }
              : fast,
          ),
          plan,
        }),
        () => apiSend<FastingPayload>("PATCH", PATH, { id, ...times }),
        "Could not save those times.",
      ),
    [write],
  )

  /**
   * Take back a fast logged by mistake, from the list in the full view. The
   * row folds away first, then the area reloads without it.
   */
  const remove = useCallback(
    (id: string) => removeEntry(`${PATH}?id=${encodeURIComponent(id)}`, { settleMs: REMOVE_SETTLE_MS }),
    [removeEntry],
  )

  return {
    view,
    /** The area's clock (re-read every minute and at each turn). */
    now,
    plan: scheduled.plan,
    /** Newest first, with what the schedule has done since the last load. */
    fasts,
    /** True until the first answer for this profile. */
    loading: data == null && query.isLoading,
    /** The state could not be read at all. */
    failed: data == null && query.error != null,
    /** A write is on its way. */
    busy: writes > 0,
    error,
    clearError: useCallback(() => setError(null), []),
    start,
    end,
    resume,
    stop,
    setRatio,
    edit,
    remove,
  }
}

export type FastingState = ReturnType<typeof useFasting>
