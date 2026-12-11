"use client"

import { ProgressBar } from "@/components/ui/progress-bar"
import { useEffect, useState, useCallback } from "react"
import { Target, Pencil, Check, X, Trash2, ChevronDown } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { pillLinkClass, surfaceCardClass } from "@/components/ui/styles"
import { apiFetch } from "@/lib/api-fetch"
import { cn } from "@/lib/utils"

export interface GoalPreset {
  type: string
  label: string
  unit: string
  placeholder: string
  direction?: "up" | "down"
}

interface CategoryGoalProps {
  category: string
  values: Record<string, number>
  presets: GoalPreset[]
  color?: string
}

interface GoalData {
  id: string
  goalType: string
  direction: string
  target: number
  unit: string
}

function formatPaceValue(minutes: number): string {
  if (!minutes || minutes <= 0) return "—"
  const m = Math.floor(minutes)
  const s = Math.round((minutes - m) * 60)
  return `${m}:${s.toString().padStart(2, "0")}`
}

function parsePaceInput(input: string): number | null {
  if (input.includes(":")) {
    const [m, s] = input.split(":")
    const mins = parseInt(m)
    const secs = parseInt(s || "0")
    if (Number.isNaN(mins)) return null
    return mins + secs / 60
  }
  const v = parseFloat(input)
  return Number.isNaN(v) ? null : v
}

function computeProgress(
  current: number,
  target: number,
  direction: string
): number {
  if (target <= 0) return 0
  if (direction === "down") {
    if (current <= 0) return 100
    if (current <= target) return 100
    return Math.min((target / current) * 100, 100)
  }
  return Math.min((current / target) * 100, 100)
}

function isGoalComplete(current: number, target: number, direction: string): boolean {
  if (target <= 0) return false
  if (direction === "down") return current <= target && current > 0
  return current >= target
}

function formatDisplayValue(value: number, goalType: string): string {
  if (goalType === "pace") return formatPaceValue(value)
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k`
  if (Number.isInteger(value)) return value.toLocaleString()
  return (Math.round(value * 10) / 10).toLocaleString()
}

export function CategoryGoal({
  category,
  values,
  presets,
  color = "oklch(0.82 0.18 110)",
}: CategoryGoalProps) {
  const [goal, setGoal] = useState<GoalData | null>(null)
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [selectedPreset, setSelectedPreset] = useState<GoalPreset | null>(null)
  const [targetInput, setTargetInput] = useState("")
  const [loaded, setLoaded] = useState(false)

  const fetchGoal = useCallback(() => {
    apiFetch(`/api/goals?category=${category}`)
      .then(async (r) => {
        const data = await r.json()
        if (data && data.id) {
          setGoal(data)
          setTargetInput(
            data.goalType === "pace"
              ? formatPaceValue(data.target)
              : String(data.target)
          )
        } else {
          setGoal(null)
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [category])

  useEffect(() => {
    fetchGoal()
  }, [fetchGoal])

  const activePreset = goal
    ? presets.find((p) => p.type === goal.goalType) ?? presets[0]
    : selectedPreset

  const currentValue = goal
    ? (values[goal.goalType] ?? 0)
    : 0

  async function handleSave() {
    const preset = activePreset
    if (!preset) return

    let val: number | null
    if (preset.type === "pace") {
      val = parsePaceInput(targetInput)
    } else {
      val = parseFloat(targetInput)
    }
    if (val == null || val <= 0) return

    const method = goal ? "PUT" : "POST"
    const payload = goal
      ? {
          id: goal.id,
          target: val,
          unit: preset.unit,
          goalType: preset.type,
          direction: preset.direction ?? "up",
        }
      : {
          category,
          goalType: preset.type,
          direction: preset.direction ?? "up",
          target: val,
          unit: preset.unit,
          active: true,
        }

    const res = await apiFetch("/api/goals", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })

    if (res.ok) {
      const saved = await res.json()
      setGoal(saved)
      setEditing(false)
      setPicking(false)
      setSelectedPreset(null)
      window.dispatchEvent(
        new CustomEvent("grid:goals-updated", { detail: { category } })
      )
    }
  }

  async function handleDelete() {
    if (!goal) return
    const res = await apiFetch(`/api/goals?id=${goal.id}`, { method: "DELETE" })
    if (res.ok) {
      setGoal(null)
      setTargetInput("")
      setEditing(false)
      setPicking(false)
      setSelectedPreset(null)
      window.dispatchEvent(
        new CustomEvent("grid:goals-updated", { detail: { category } })
      )
    }
  }

  function handleCancel() {
    setEditing(false)
    setPicking(false)
    setSelectedPreset(null)
    if (goal) {
      setTargetInput(
        goal.goalType === "pace"
          ? formatPaceValue(goal.target)
          : String(goal.target)
      )
    }
  }

  function handlePickPreset(preset: GoalPreset) {
    setSelectedPreset(preset)
    setTargetInput("")
    setPicking(false)
    setEditing(true)
  }

  function handleStartEdit() {
    setSelectedPreset(
      presets.find((p) => p.type === goal?.goalType) ?? presets[0]
    )
    setEditing(true)
  }

  function handleChangeType() {
    setPicking(true)
    setEditing(false)
  }

  if (!loaded) return null

  const pct = goal
    ? computeProgress(currentValue, goal.target, goal.direction)
    : 0
  const complete = goal
    ? isGoalComplete(currentValue, goal.target, goal.direction)
    : false

  // --- Preset picker ---
  if (picking || (!goal && !editing && !picking)) {
    if (picking) {
      return (
        <div className={cn(surfaceCardClass, "animate-fade-up space-y-2.5 px-3.5 py-3")}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="h-3.5 w-3.5" style={{ color }} aria-hidden />
              <span className="text-xs font-medium text-muted-foreground">
                Choose goal type
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCancel}
              aria-label="Cancel"
              className="text-muted-foreground"
            >
              <X aria-hidden />
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <Button
                key={p.type}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handlePickPreset(p)}
                className="text-xs text-muted-foreground"
              >
                {p.label}
                <span className="text-muted-foreground/60">
                  {p.unit}
                </span>
              </Button>
            ))}
          </div>
        </div>
      )
    }

    // No goal, show "Set a goal"
    return (
      <div className={cn(surfaceCardClass, "animate-fade-up p-1.5")}>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            if (presets.length === 1) {
              handlePickPreset(presets[0])
            } else {
              setPicking(true)
            }
          }}
          className="w-full text-xs text-muted-foreground"
        >
          <Target className="size-3.5" aria-hidden />
          Set a goal
        </Button>
      </div>
    )
  }

  // --- Editing ---
  if (editing && activePreset) {
    return (
      <div className={cn(surfaceCardClass, "animate-fade-up space-y-2 px-3.5 py-3")}>
        <div className="flex items-center gap-2 flex-wrap">
          <Target className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden />
          <span className="text-xs font-medium text-muted-foreground shrink-0">
            {activePreset.label}
          </span>
          {presets.length > 1 && (
            <button
              type="button"
              onClick={handleChangeType}
              className={cn(pillLinkClass, "gap-0.5 text-primary/80 hover:text-primary")}
            >
              Change
              <ChevronDown className="size-3" aria-hidden />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type={activePreset.type === "pace" ? "text" : "number"}
            min="0"
            step="any"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleSave() }}
            placeholder={activePreset.placeholder}
            className="w-28"
            autoFocus
          />
          <span className="text-xs text-muted-foreground shrink-0">{activePreset.unit}</span>
          {activePreset.direction === "down" && (
            <span className="text-[11px] text-muted-foreground/70 italic shrink-0">or less</span>
          )}
          <div className="flex items-center gap-0.5 ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleSave}
              aria-label="Save goal"
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Check aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleCancel}
              aria-label="Cancel"
              className="text-muted-foreground"
            >
              <X aria-hidden />
            </Button>
            {goal && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleDelete}
                aria-label="Delete goal"
                className="text-muted-foreground/60 hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // --- Active goal display ---
  if (goal && activePreset) {
    const displayCurrent = formatDisplayValue(currentValue, goal.goalType)
    const displayTarget = formatDisplayValue(goal.target, goal.goalType)

    return (
      <div className={cn(surfaceCardClass, "animate-fade-up space-y-2 px-3.5 py-3")}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="h-3.5 w-3.5" style={{ color }} aria-hidden />
            <span className="text-xs font-medium text-muted-foreground">
              {activePreset.label}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums">
              {displayCurrent}
              <span className="text-muted-foreground font-medium">
                {" "}
                {goal.direction === "down" ? "→" : "/"} {displayTarget}
              </span>
              <span className="text-[11px] text-muted-foreground/70 ml-1">
                {goal.unit}
              </span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleStartEdit}
              aria-label="Edit goal"
              className="text-muted-foreground/70"
            >
              <Pencil aria-hidden />
            </Button>
          </div>
        </div>
        <ProgressBar
          value={pct}
          className="bg-muted/20"
          color={complete ? color : `color-mix(in oklch, ${color} 80%, transparent)`}
          glow={pct > 0 ? `0 0 8px color-mix(in oklch, ${color} 30%, transparent)` : "none"}
        />
        {complete && (
          <p
            className="text-center text-xs font-semibold animate-count-up"
            style={{ color }}
          >
            Goal reached
          </p>
        )}
      </div>
    )
  }

  return null
}
