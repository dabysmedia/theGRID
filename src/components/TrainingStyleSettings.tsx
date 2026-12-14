"use client"

import { useEffect, useState } from "react"
import { Activity, Dumbbell, HeartPulse, Save, Weight } from "lucide-react"
import { OptionCard } from "@/components/ui/option-card"
import { Button } from "@/components/ui/button"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import {
  normalizeTrainingStyle,
  TRAINING_STYLE_DEFINITIONS,
  TRAINING_STYLES,
  type TrainingStyle,
} from "@/lib/workouts/training-style"
import { cn } from "@/lib/utils"

const STYLE_DETAILS: Record<
  TrainingStyle,
  { Icon: typeof Activity; points: string[] }
> = {
  science_based: {
    Icon: Activity,
    points: ["Existing progression behavior", "Adaptive working-set volume", "8–12 reps · 2 RIR default"],
  },
  classic: {
    Icon: Dumbbell,
    points: ["2 hard sets per exercise", "Heavier 6–10 rep target", "Aim 1 RIR · failure optional"],
  },
  strength: {
    Icon: Weight,
    points: ["5 sets of 5 per exercise", "Heavy load · aim 2 RIR", "Add weight once all five sets land"],
  },
  general: {
    Icon: HeartPulse,
    points: ["3 sets per exercise", "Lighter 10–15 rep target", "Aim 3 RIR · well short of failure"],
  },
}

const SAVED_MESSAGES: Record<TrainingStyle, string> = {
  science_based: "Science-Based saved. Existing adaptive progression behavior is active.",
  classic: "Classic saved. New workouts use two hard sets per exercise and near-failure guidance.",
  strength: "Strength 5×5 saved. New workouts use five sets of five on a heavy load.",
  general: "General fitness saved. New workouts use three easier sets of 10–15 reps.",
}

export function TrainingStyleSettings() {
  const { user, refreshUsers } = useUser()
  const [selected, setSelected] = useState<TrainingStyle>("science_based")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    setSelected(normalizeTrainingStyle(user?.trainingStyle))
    setMessage("")
    setError("")
  }, [user?.id, user?.trainingStyle])

  if (!user) return null

  const saved = normalizeTrainingStyle(user.trainingStyle)
  const dirty = selected !== saved

  async function save() {
    if (busy || !dirty) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const response = await apiFetch("/api/user/training-style", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trainingStyle: selected }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Could not save training style.")
      }
      await refreshUsers()
      setMessage(SAVED_MESSAGES[selected])
      window.dispatchEvent(new CustomEvent("grid:training-style-updated"))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save training style.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold tracking-wide text-foreground">Training style</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
          Choose how the workout coach sets volume, effort, and progressive-overload targets for this profile.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Training style">
        {TRAINING_STYLES.map((style) => {
          const definition = TRAINING_STYLE_DEFINITIONS[style]
          const details = STYLE_DETAILS[style]
          const Icon = details.Icon
          const active = selected === style
          return (
            <OptionCard
              key={style}
              selected={active}
              icon={Icon}
              title={definition.label}
              description={definition.description}
              disabled={busy}
              onClick={() => {
                setSelected(style)
                setMessage("")
                setError("")
              }}
              className="p-4"
            >
              <ul className="mt-3 space-y-1.5">
                {details.points.map((point) => (
                  <li key={point} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className={cn("size-1 shrink-0 rounded-full", active ? "bg-primary" : "bg-muted-foreground/45")} />
                    {point}
                  </li>
                ))}
              </ul>
            </OptionCard>
          )
        })}
      </div>

      <p className="rounded-xl border border-amber-400/15 bg-amber-400/[0.045] px-3 py-2.5 text-[10px] leading-relaxed text-muted-foreground/75">
        Classic treats failure as optional, not required. Keep reps controlled and stop a set if pain appears or technique breaks down.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="glass" size="sm" disabled={busy || !dirty} onClick={() => void save()}>
          <Save className="size-3.5" aria-hidden />
          {busy ? "Saving…" : "Save training style"}
        </Button>
        <span className="text-[10px] text-muted-foreground/55">Saved per profile</span>
      </div>

      {error ? <p className="text-[11px] text-destructive" role="alert">{error}</p> : null}
      {message ? <p className="text-[11px] leading-snug text-primary/90">{message}</p> : null}
    </div>
  )
}

