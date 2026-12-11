"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { CalendarDays, CalendarRange, MoonStar } from "lucide-react"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import {
  DEFAULT_WORK_CYCLE_ANCHOR,
  DEFAULT_WORK_CYCLE_PATTERN,
  getTrackingPeriod,
} from "@/lib/work-cycle"
import { stepsDayKey } from "@/lib/steps-day"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OptionCard } from "@/components/ui/option-card"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { cn } from "@/lib/utils"

const labelClass = "text-xs font-medium text-muted-foreground"

/**
 * Work schedule: a regular 7-day Monday–Friday week (default) or the 8-day
 * 2 days · 2 nights · 4 off rotation. The choice sets the tracking period that
 * workout goals and training load run on across the app (`getTrackingPeriod`).
 */
export function WorkCycleSettings() {
  const { user, refreshUsers } = useUser()
  const [enabled, setEnabled] = useState(false)
  const [anchorDate, setAnchorDate] = useState(DEFAULT_WORK_CYCLE_ANCHOR)
  const [goal, setGoal] = useState(3)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (!user) return
    setEnabled(user.workCycleEnabled ?? false)
    setAnchorDate(user.workCycleAnchorDate ?? DEFAULT_WORK_CYCLE_ANCHOR)
    setGoal(user.workoutGoalPerCycle ?? 3)
  }, [user])

  const preview = useMemo(
    () => getTrackingPeriod(stepsDayKey(), {
      enabled,
      anchorDate,
      length: 8,
      patternJson: JSON.stringify(DEFAULT_WORK_CYCLE_PATTERN),
      goal,
    }),
    [enabled, anchorDate, goal],
  )

  const dirty =
    !!user &&
    (enabled !== (user.workCycleEnabled ?? false) ||
      (enabled && anchorDate !== (user.workCycleAnchorDate ?? DEFAULT_WORK_CYCLE_ANCHOR)) ||
      goal !== (user.workoutGoalPerCycle ?? 3))

  const save = useCallback(async () => {
    if (!user) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const response = await apiFetch("/api/user/work-cycle", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, anchorDate, goal }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not save your work schedule.")
        return
      }
      await refreshUsers()
      setMessage(
        enabled
          ? `Saved: 8-day rotation, ${goal} training sessions per rotation.`
          : `Saved: standard week, ${goal} training sessions per week.`,
      )
    } catch {
      setError("Could not reach the server. Try again.")
    } finally {
      setBusy(false)
    }
  }, [user, enabled, anchorDate, goal, refreshUsers])

  if (!user) return null

  return (
    <div className="space-y-4">
      <SectionHeading
        icon={CalendarRange}
        title="Work schedule"
        description="Sets the week your training goals and load reset on. Other schedule-aware features follow it too."
      />

      <div role="radiogroup" aria-label="Work schedule" className="grid gap-2 sm:grid-cols-2">
        <OptionCard
          selected={!enabled}
          icon={CalendarDays}
          title="Standard week"
          description="Monday–Friday work week. Goals run on a 7-day week starting Monday."
          onClick={() => setEnabled(false)}
          disabled={busy}
        />
        <OptionCard
          selected={enabled}
          icon={MoonStar}
          title="8-day rotation"
          description="2 day shifts, 2 night shifts, 4 days off. Goals run on each 8-day rotation."
          onClick={() => setEnabled(true)}
          disabled={busy}
        />
      </div>

      <div
        className={cn("grid gap-1", enabled ? "grid-cols-8" : "grid-cols-7")}
        aria-label={enabled ? "Your 8-day rotation" : "Your week"}
      >
        {preview.labels.map((label, index) => (
          <div
            key={`${label}-${index}`}
            className={cn(
              "flex aspect-square items-center justify-center rounded-lg border text-[10px] font-semibold tabular-nums",
              index === preview.dayIndex
                ? "border-primary/45 bg-primary/10 text-primary"
                : "border-white/10 bg-white/[0.025] text-muted-foreground",
            )}
            aria-current={index === preview.dayIndex ? "date" : undefined}
          >
            {label}
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        {enabled ? (
          <>
            Today is <span className="font-semibold text-foreground">rotation day {preview.dayNumber}</span>
            {preview.phase !== "calendar" ? ` · ${preview.phaseLabel}` : ""}.
          </>
        ) : (
          <>Your week resets every Monday.</>
        )}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        {enabled && (
          <label className="block space-y-1.5">
            <span className={labelClass}>Rotation day 1</span>
            <Input
              type="date"
              value={anchorDate}
              onChange={(event) => setAnchorDate(event.target.value)}
              disabled={busy}
            />
          </label>
        )}
        <label className="block space-y-1.5">
          <span className={labelClass}>Training sessions per {enabled ? "rotation" : "week"}</span>
          <Input
            type="number"
            min={1}
            max={14}
            value={goal}
            onChange={(event) => setGoal(Number(event.target.value))}
            disabled={busy}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="glass" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? "Saving…" : "Save schedule"}
        </Button>
        {message && !dirty && (
          <p role="status" className="text-xs text-muted-foreground">{message}</p>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
