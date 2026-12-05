"use client"

import { useCallback, useEffect, useState } from "react"
import { CalendarDays } from "lucide-react"
import { PlanCardioOptions } from "@/components/workouts/PlanCardioOptions"
import { PlanDayOptions } from "@/components/workouts/PlanDayOptions"
import { apiFetch } from "@/lib/api-fetch"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { plannedCardioText, setPlannedCardio, type PlannedCardioRow } from "@/lib/cardio-plan"
import {
  isFuturePlanDay,
  replacePlannedDay,
  type PlanDayChoice,
  type PlannedWorkoutRow,
  type PlanRoutine,
} from "@/lib/workouts/plan-day"
import {
  normalizeTrainingSplit,
  TRAINING_SPLIT_DEFINITIONS,
  trainingSplitFocuses,
  type TrainingSplit,
} from "@/lib/workouts/training-split"

/**
 * Community calendar planning panel for one future day of the signed-in user. Same
 * choices and persistence as the Workout planner modal (`PlanDayOptions` +
 * `replacePlannedDay` against `/api/workout-plans`), plus the user's saved routines,
 * and an independent planned cardio (`PlanCardioOptions` + `setPlannedCardio`).
 * Every request carries the signed-in user's `x-user-id`, so it never touches another
 * member's days.
 */
export function CommunityPlanDay({
  date,
  userId,
  trainingSplit,
  timeZone,
}: {
  date: string
  userId: string
  trainingSplit?: TrainingSplit
  timeZone?: string | null
}) {
  const [plans, setPlans] = useState<PlannedWorkoutRow[]>([])
  const [cardio, setCardio] = useState<PlannedCardioRow | null>(null)
  const [templates, setTemplates] = useState<PlanRoutine[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState("")

  const loadPlans = useCallback(
    async (signal?: AbortSignal) => {
      setError("")
      try {
        const [response, cardioResponse] = await Promise.all([
          apiFetch(`/api/workout-plans?from=${date}&to=${date}&_=${Date.now()}`, {
            cache: "no-store",
            signal,
          }),
          apiFetch(`/api/cardio-plans?from=${date}&to=${date}&_=${Date.now()}`, {
            cache: "no-store",
            signal,
          }),
        ])
        const data = (await response.json().catch(() => ({}))) as {
          plans?: PlannedWorkoutRow[]
          error?: string
        }
        const cardioData = (await cardioResponse.json().catch(() => ({}))) as {
          plans?: PlannedCardioRow[]
          error?: string
        }
        if (!response.ok) throw new Error(data.error ?? "Could not load workout plans.")
        if (!cardioResponse.ok) throw new Error(cardioData.error ?? "Could not load planned cardio.")
        if (signal?.aborted) return
        setCardio(
          (Array.isArray(cardioData.plans) ? cardioData.plans : []).find(
            (plan) => utcCalendarDayKeyFromIso(plan.date) === date,
          ) ?? null,
        )
        setPlans(
          (Array.isArray(data.plans) ? data.plans : []).filter(
            (plan) => utcCalendarDayKeyFromIso(plan.date) === date,
          ),
        )
      } catch (loadError) {
        if (signal?.aborted) return
        setPlans([])
        setCardio(null)
        setError(loadError instanceof Error ? loadError.message : "Could not load workout plans.")
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [date],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadPlans(controller.signal)
    return () => controller.abort()
  }, [loadPlans, userId])

  useEffect(() => {
    const controller = new AbortController()
    void apiFetch(`/api/workout-templates?_=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => [])
        if (!response.ok) throw new Error("Could not load routines.")
        if (!controller.signal.aborted) {
          setTemplates(
            Array.isArray(data)
              ? (data as PlanRoutine[]).map(({ id, name }) => ({ id, name }))
              : [],
          )
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError((value) => value || "Could not load saved routines.")
      })
    return () => controller.abort()
  }, [userId])

  const split = normalizeTrainingSplit(trainingSplit)
  const focuses = trainingSplitFocuses(split)
  const splitLabel = TRAINING_SPLIT_DEFINITIONS[split].label

  async function choose(choice: PlanDayChoice, key: string) {
    if (savingKey != null || !isFuturePlanDay(date, new Date(), timeZone)) return
    setSavingKey(key)
    setError("")
    try {
      const created = await replacePlannedDay({
        date,
        existing: plans,
        choice,
        templates,
        fetcher: apiFetch,
      })
      setPlans(created ? [created] : [])
      // Community (and every other tracker) refetches on this, so the calendar cell updates.
      window.dispatchEvent(new CustomEvent("grid:log-saved"))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not schedule workout.")
      void loadPlans()
    } finally {
      setSavingKey(null)
    }
  }

  async function chooseCardio(minutes: number | null) {
    if (savingKey != null || !isFuturePlanDay(date, new Date(), timeZone)) return
    setSavingKey(minutes == null ? "cardio:clear" : "cardio:" + minutes)
    setError("")
    try {
      setCardio(await setPlannedCardio({ date, existing: cardio, minutes, fetcher: apiFetch }))
      window.dispatchEvent(new CustomEvent("grid:log-saved"))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not plan cardio.")
      void loadPlans()
    } finally {
      setSavingKey(null)
    }
  }

  const summary = [
    ...plans.map((plan) => plan.name),
    ...(cardio ? [plannedCardioText(cardio.minutes)] : []),
  ]

  return (
    <div className="glass-panel animate-fade-up stagger-2 space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <CalendarDays className="size-4" aria-hidden />
        </span>
        <div className="min-w-0" aria-live="polite">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Planned</p>
          <p className="truncate text-sm font-semibold">
            {loading ? "Loading…" : summary.length ? summary.join(" · ") : "Nothing planned yet"}
          </p>
        </div>
      </div>
      {!loading && (
        <PlanDayOptions
          headingId="community-plan-heading"
          focuses={focuses}
          splitLabel={splitLabel}
          plans={plans}
          savingKey={savingKey}
          onFocus={(focus) => void choose({ kind: "focus", focus }, focus.id)}
          onClear={() => void choose(null, "clear")}
          routines={templates}
          onRoutine={(routine) => void choose({ kind: "routine", routine }, "routine:" + routine.id)}
        />
      )}
      {!loading && (
        <PlanCardioOptions
          headingId="community-plan-cardio-heading"
          planned={cardio}
          savingKey={savingKey}
          onPick={(minutes) => void chooseCardio(minutes)}
        />
      )}
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}
