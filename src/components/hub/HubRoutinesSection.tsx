"use client"

import { useMemo, useState, type CSSProperties } from "react"
import Link from "next/link"
import { Dumbbell, Pencil, Play, Plus, Search, X } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { plannedWorkoutMatchesTemplate } from "@/lib/workouts/planned-workout-match"
import {
  filterRoutines,
  parseRoutineExercises,
  parseRoutineTags,
  routineMuscleGroups,
  routinePreview,
  routineSetCount,
  routineTagCounts,
  type RoutineExerciseLike,
} from "@/lib/workouts/routine-browse"

export interface HubRoutineTemplate {
  id: string
  name: string
  exercises: string | RoutineExerciseLike[]
  tags?: string | null
  coverImageUrl?: string | null
  sortOrder?: number
}

export const NEW_ROUTINE_HREF = "/workouts?newRoutine=1"

/** Tag chips appear once there is enough to sort through. */
const TAG_FILTER_MIN_ROUTINES = 4
const SEARCH_MIN_ROUTINES = 7

const ACCENT_BUTTON =
  "border-[#dce95c]/30 bg-[#c4d632]/[0.12] text-[#eff78c] hover:border-[#dce95c]/45 hover:bg-[#c4d632]/[0.18]"
const QUIET_BUTTON =
  "border-white/10 bg-white/[0.035] text-muted-foreground/85 hover:border-[#c4d632]/35 hover:bg-[#c4d632]/[0.06] hover:text-[#e8f07a]"
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30"

function editRoutineHref(id: string): string {
  return `/workouts?editRoutine=${encodeURIComponent(id)}`
}

/**
 * Routines browser for the hub Workouts panel: an always-visible "New routine"
 * action, optional tag/search filtering, one tile per routine, and a preview
 * dialog. Creating and editing happen in the routine builder on `/workouts`.
 */
export function HubRoutinesSection({
  templates,
  status,
  onRetry,
  plannedToday,
  primaryPlanId,
  primaryPlanTemplateId,
  startingId,
  onStartRoutine,
  onStartPlanned,
  modeLabel,
  workingSetTarget,
  isToday,
  className,
  style,
}: {
  templates: HubRoutineTemplate[]
  status: "loading" | "ready" | "error"
  onRetry: () => void
  plannedToday: Array<{ id: string; name: string; exercises: string }>
  /** Scheduled session shown in the hero card, when there is one. */
  primaryPlanId: string | null
  /** Routine that scheduled session was copied from — its tile starts the scheduled session. */
  primaryPlanTemplateId: string | null
  /** Routine id, `planned:<sessionId>`, or `free` while a start is in flight. */
  startingId: string | null
  onStartRoutine: (id: string) => void
  onStartPlanned: (sessionId: string) => void
  modeLabel: string
  /** Fixed working sets per movement for the active training style, if any. */
  workingSetTarget: number | null
  isToday: boolean
  className?: string
  style?: CSSProperties
}) {
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [activeTag, setActiveTag] = useState<string | null>(null)

  const tagCounts = useMemo(() => routineTagCounts(templates), [templates])
  const showTagFilter =
    templates.length >= TAG_FILTER_MIN_ROUTINES && tagCounts.length >= 2
  const showSearch = templates.length >= SEARCH_MIN_ROUTINES
  /* A filter whose control is gone (routines deleted elsewhere) must not keep hiding rows. */
  const effectiveTag =
    showTagFilter && activeTag && tagCounts.some((t) => t.tag === activeTag) ? activeTag : null
  const effectiveQuery = showSearch ? query : ""
  const filtering = Boolean(effectiveTag) || effectiveQuery.trim().length > 0
  const visible = useMemo(
    () => filterRoutines(templates, { query: effectiveQuery, tag: effectiveTag }),
    [templates, effectiveQuery, effectiveTag],
  )

  function setCount(exs: RoutineExerciseLike[]): number {
    return workingSetTarget != null
      ? exs.length * workingSetTarget
      : exs.reduce((sum, exercise) => sum + routineSetCount(exercise), 0)
  }

  function startTemplate(id: string) {
    if (primaryPlanId && id === primaryPlanTemplateId) onStartPlanned(primaryPlanId)
    else onStartRoutine(id)
  }

  function isBusy(id: string): boolean {
    if (primaryPlanId && id === primaryPlanTemplateId) {
      return startingId === `planned:${primaryPlanId}`
    }
    return startingId === id
  }

  const previewTmpl = previewId ? templates.find((t) => t.id === previewId) ?? null : null
  const previewExs = previewTmpl ? parseRoutineExercises(previewTmpl.exercises) : []
  const previewTags = previewTmpl ? parseRoutineTags(previewTmpl.tags) : []

  return (
    <div className={cn("space-y-3", className)} style={style}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="type-hud-caption">
            Routines
            {status === "ready" && templates.length > 0 ? (
              <span className="ml-1.5 tabular-nums text-muted-foreground/50">
                {templates.length}
              </span>
            ) : null}
          </p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground/50">
            {modeLabel} mode
          </p>
        </div>
        {/* The empty state carries its own, larger create action. */}
        {status === "ready" && templates.length === 0 ? null : (
          <Link
            href={NEW_ROUTINE_HREF}
            className={cn(
              "inline-flex h-10 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl border px-3.5 text-[10px] font-semibold uppercase tracking-[0.13em] shadow-[0_8px_26px_rgba(196,214,50,0.045)] transition-colors",
              ACCENT_BUTTON,
              FOCUS_RING,
            )}
          >
            <Plus className="size-3.5" aria-hidden />
            New routine
          </Link>
        )}
      </div>

      {status === "loading" ? (
        <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
          Loading routines…
        </p>
      ) : null}

      {status === "error" ? (
        <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
          Couldn&apos;t load routines.{" "}
          <button
            type="button"
            onClick={onRetry}
            className="text-foreground/75 underline-offset-2 hover:text-[#e8f07a] hover:underline"
          >
            Retry
          </button>
        </p>
      ) : null}

      {status === "ready" && templates.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#dce95c]/20 bg-[#c4d632]/[0.025] px-5 py-7 text-center">
          <div className="grid size-11 place-items-center rounded-full border border-[#dce95c]/15 bg-[#c4d632]/[0.06] text-[#dce95c]/70">
            <Dumbbell className="size-5" aria-hidden />
          </div>
          <div>
            <p className="font-heading text-base font-semibold tracking-tight text-foreground/95">
              No routines yet
            </p>
            <p className="mx-auto mt-1 max-w-[17rem] text-[11px] leading-relaxed text-muted-foreground/60">
              Set up your exercises, sets and target reps once, then start the workout in one tap.
            </p>
          </div>
          <Link
            href={NEW_ROUTINE_HREF}
            className={cn(
              "inline-flex h-11 w-full max-w-[17rem] touch-manipulation items-center justify-center gap-2 rounded-xl border px-5 text-[11px] font-semibold uppercase tracking-[0.13em] transition-colors",
              ACCENT_BUTTON,
              FOCUS_RING,
            )}
          >
            <Plus className="size-3.5" aria-hidden />
            Create your first routine
          </Link>
        </div>
      ) : null}

      {showSearch ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/45"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search routines or exercises"
            aria-label="Search routines"
            className="h-10 w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-9 text-base text-foreground/90 outline-none transition-colors placeholder:text-muted-foreground/40 focus:border-[#c4d632]/35 sm:text-[13px] [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className={cn(
                "absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground/60 hover:text-foreground",
                FOCUS_RING,
              )}
              aria-label="Clear search"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}

      {showTagFilter ? (
        <div
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Filter routines by tag"
        >
          {[{ tag: null as string | null, label: "All", count: templates.length }]
            .concat(tagCounts.map((t) => ({ tag: t.tag, label: t.tag, count: t.count })))
            .map((chip) => {
              const on = chip.tag === effectiveTag
              return (
                <button
                  key={chip.tag ?? "__all"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setActiveTag(chip.tag)}
                  className={cn(
                    "inline-flex h-8 shrink-0 touch-manipulation items-center gap-1.5 rounded-lg border px-2.5 text-[10px] font-semibold transition-colors",
                    on
                      ? "border-[#dce95c]/35 bg-[#c4d632]/[0.14] text-[#eff78c]"
                      : "border-white/10 bg-white/[0.03] text-muted-foreground/70 hover:border-[#c4d632]/30 hover:text-[#e8f07a]",
                    FOCUS_RING,
                  )}
                >
                  <span className="max-w-[8rem] truncate">{chip.label}</span>
                  <span className="tabular-nums opacity-55">{chip.count}</span>
                </button>
              )
            })}
        </div>
      ) : null}

      {templates.length > 0 && visible.length === 0 ? (
        <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
          No routines match.{" "}
          <button
            type="button"
            onClick={() => {
              setQuery("")
              setActiveTag(null)
            }}
            className="text-foreground/75 underline-offset-2 hover:text-[#e8f07a] hover:underline"
          >
            Clear filters
          </button>
        </p>
      ) : null}

      {visible.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {visible.map((tmpl) => {
            const exs = parseRoutineExercises(tmpl.exercises)
            const tags = parseRoutineTags(tmpl.tags)
            const cover = tmpl.coverImageUrl?.trim()
            const muscles = routineMuscleGroups(exs, 3)
            const sets = setCount(exs)
            const isPlanned = plannedToday.some((plan) =>
              plannedWorkoutMatchesTemplate(plan, tmpl, templates),
            )
            return (
              <div
                key={tmpl.id}
                data-routine-tile={tmpl.id}
                className={cn(
                  "group relative flex min-w-0 overflow-hidden rounded-2xl border bg-white/[0.02] transition-colors hover:border-[#c4d632]/25 hover:bg-[#c4d632]/[0.025]",
                  isPlanned
                    ? "border-[#dce95c]/25 bg-[#c4d632]/[0.04] shadow-[inset_3px_0_0_rgba(220,233,92,0.55)]"
                    : "border-white/[0.07]",
                )}
              >
                <button
                  type="button"
                  onClick={() => setPreviewId(tmpl.id)}
                  className={cn(
                    "relative m-2.5 mr-0 w-[4.75rem] shrink-0 self-stretch overflow-hidden rounded-xl bg-white/[0.035] touch-manipulation sm:w-[5.25rem]",
                    FOCUS_RING,
                  )}
                  aria-label={`Preview ${tmpl.name}`}
                  tabIndex={-1}
                >
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={cover}
                      alt=""
                      className="pointer-events-none absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-br from-white/[0.06] via-transparent to-[#c4d632]/[0.06]">
                      <Dumbbell className="size-7 text-muted-foreground/20" aria-hidden />
                    </span>
                  )}
                </button>

                <div className="flex min-w-0 flex-1 flex-col p-3">
                  <div className="flex min-w-0 items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewId(tmpl.id)}
                      className={cn(
                        "min-w-0 flex-1 rounded text-left touch-manipulation",
                        FOCUS_RING,
                      )}
                    >
                      <span className="line-clamp-1 text-[15px] font-semibold leading-snug text-foreground/95 group-hover:text-[#e8f07a]">
                        {tmpl.name}
                      </span>
                      <span className="mt-0.5 line-clamp-1 text-[11px] tabular-nums leading-relaxed text-muted-foreground/60">
                        {exs.length} movement{exs.length === 1 ? "" : "s"} · {sets} set
                        {sets === 1 ? "" : "s"}
                      </span>
                    </button>
                    <Link
                      href={editRoutineHref(tmpl.id)}
                      className={cn(
                        "-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground/55 transition-colors hover:bg-white/[0.05] hover:text-[#e8f07a] touch-manipulation",
                        FOCUS_RING,
                      )}
                      aria-label={`Edit ${tmpl.name}`}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </Link>
                  </div>

                  <p
                    className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground/45"
                    title={exs.map((e) => e.name).join(", ")}
                  >
                    {muscles.length > 0 ? muscles.join(" · ") : routinePreview(exs)}
                  </p>

                  {isPlanned || tags.length > 0 ? (
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1">
                      {isPlanned ? (
                        <span className="inline-flex max-w-[7rem] truncate rounded-md border border-[#dce95c]/30 bg-[#c4d632]/[0.13] px-1.5 py-0.5 text-[9px] font-semibold text-[#e8f07a]">
                          Planned {isToday ? "today" : "this day"}
                        </span>
                      ) : null}
                      {tags.slice(0, 2).map((tag, index) => (
                        <span
                          key={`${tag}-${index}`}
                          className="inline-flex max-w-[6.5rem] truncate rounded-md border border-[#c4d632]/20 bg-[#c4d632]/[0.08] px-1.5 py-0.5 text-[9px] font-semibold text-[#dce95c]/85"
                        >
                          {tag}
                        </span>
                      ))}
                      {tags.length > 2 ? (
                        <span className="text-[9px] font-semibold tabular-nums text-muted-foreground/45">
                          +{tags.length - 2}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-auto pt-2.5">
                    <button
                      type="button"
                      disabled={startingId != null}
                      onClick={() => startTemplate(tmpl.id)}
                      className={cn(
                        "inline-flex h-9 w-full touch-manipulation items-center justify-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors disabled:opacity-50",
                        isPlanned ? ACCENT_BUTTON : QUIET_BUTTON,
                        FOCUS_RING,
                      )}
                    >
                      <Play className="size-3 shrink-0" aria-hidden />
                      {isBusy(tmpl.id) ? "Starting…" : isPlanned ? "Start planned" : "Start"}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}

          {!filtering ? (
            <Link
              href={NEW_ROUTINE_HREF}
              className={cn(
                "flex min-h-[4.5rem] touch-manipulation items-center justify-center gap-2 rounded-2xl border border-dashed border-white/[0.12] px-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground/65 transition-colors hover:border-[#c4d632]/35 hover:bg-[#c4d632]/[0.03] hover:text-[#e8f07a]",
                FOCUS_RING,
              )}
            >
              <Plus className="size-3.5" aria-hidden />
              New routine
            </Link>
          ) : null}
        </div>
      ) : null}

      <Dialog open={previewTmpl != null} onOpenChange={(open) => !open && setPreviewId(null)}>
        <DialogContent
          showCloseButton
          className={cn(
            "glass-frost max-w-md gap-0 p-0",
            "[&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3",
          )}
        >
          {previewTmpl ? (
            <div className="max-h-[82dvh] overflow-y-auto overscroll-contain">
              {previewTmpl.coverImageUrl?.trim() ? (
                <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-white/[0.06] bg-muted/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewTmpl.coverImageUrl.trim()}
                    alt=""
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background/80 to-transparent"
                    aria-hidden
                  />
                </div>
              ) : null}
              <div className="space-y-1 px-4 pb-2 pt-4 pr-12">
                <DialogHeader className="space-y-1 text-left">
                  <DialogTitle className="type-hud-title normal-case tracking-[0.08em]">
                    {previewTmpl.name}
                  </DialogTitle>
                  <DialogDescription className="type-hud-caption normal-case tracking-normal text-muted-foreground/65">
                    {previewExs.length} exercise{previewExs.length === 1 ? "" : "s"}
                    {previewTags.length > 0 ? ` · ${previewTags.join(" · ")}` : ""}
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="px-4 pb-4">
                {previewExs.length === 0 ? (
                  <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/60">
                    No exercises in this routine.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.05] border-y border-white/[0.05]">
                    {previewExs.map((ex, i) => {
                      const sets = routineSetCount(ex)
                      const reps =
                        Array.isArray(ex.setRows) && ex.setRows[0]?.reps
                          ? String(ex.setRows[0].reps)
                          : ex.targetReps
                            ? String(ex.targetReps)
                            : null
                      const muscles = (ex.primaryMuscles ?? [])
                        .map((m) => m.name)
                        .filter(Boolean)
                        .slice(0, 3)
                      return (
                        <div key={ex.id ?? `${ex.name}-${i}`} className="py-2.5">
                          <p className="text-[13px] font-semibold text-foreground/90">{ex.name}</p>
                          <p className="mt-0.5 type-hud-caption normal-case tracking-normal tabular-nums text-muted-foreground/60">
                            {sets} set{sets === 1 ? "" : "s"}
                            {reps ? ` · ${reps} reps` : ""}
                            {muscles.length > 0 ? ` · ${muscles.join(", ")}` : ""}
                          </p>
                          {ex.notes?.trim() ? (
                            <p className="mt-1 type-hud-micro normal-case tracking-normal text-muted-foreground/50">
                              {ex.notes}
                            </p>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={startingId != null}
                    onClick={() => {
                      const id = previewTmpl.id
                      setPreviewId(null)
                      startTemplate(id)
                    }}
                    className={cn(
                      "inline-flex h-11 shrink-0 touch-manipulation items-center justify-center gap-2 rounded-xl border text-[10px] font-semibold uppercase tracking-[0.13em] transition-colors disabled:opacity-50 sm:flex-1",
                      ACCENT_BUTTON,
                      FOCUS_RING,
                    )}
                  >
                    <Play className="size-3.5" aria-hidden />
                    Start this routine
                  </button>
                  <Link
                    href={editRoutineHref(previewTmpl.id)}
                    onClick={() => setPreviewId(null)}
                    className={cn(
                      "inline-flex h-11 shrink-0 touch-manipulation items-center justify-center gap-2 rounded-xl border text-[10px] font-semibold uppercase tracking-[0.13em] transition-colors sm:flex-1",
                      QUIET_BUTTON,
                      FOCUS_RING,
                    )}
                  >
                    <Pencil className="size-3.5" aria-hidden />
                    Edit routine
                  </Link>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
